import { useCallback, useEffect, useRef, useState } from "react";
import { householdErrorMessage } from "@/features/household/errors";
import { addShoppingItem, deleteShoppingItems, loadShoppingItems, setShoppingItemChecked, type ShoppingItem } from "./data-service";

/**
 * The household's list, with changes shown before they are saved. `saved` holds what the server is known to have;
 * unsaved changes lie over it, so dropping a failed one shows the item's real state again.
 */
export function useShoppingList(householdId: string, memberId: string) {
  const [saved, setSaved] = useState<ShoppingItem[]>();
  const [adding, setAdding] = useState<ShoppingItem[]>([]);
  const [checking, setChecking] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set());
  const [loadError, setLoadError] = useState("");
  const [writeError, setWriteError] = useState("");
  const loading = useRef<AbortController | null>(null);
  const writes = useRef(0);
  const lastCheck = useRef(new Map<string, Promise<void>>());
  const failedAdd = useRef<{ id: string; name: string } | null>(null);

  // Reads never overlap writes: a list read before a change was saved would show the old state.
  const refresh = useCallback(() => {
    if (writes.current > 0) return;
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    void loadShoppingItems(householdId, controller.signal).then((items) => {
      if (controller.signal.aborted) return;
      setSaved(items);
      setLoadError("");
    }, (error) => {
      if (!controller.signal.aborted) setLoadError(householdErrorMessage(error, "Alışveriş listesi alınamadı."));
    });
  }, [householdId]);

  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("focus", refreshVisible);
    window.addEventListener("online", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      loading.current?.abort();
      window.removeEventListener("focus", refreshVisible);
      window.removeEventListener("online", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [refresh]);

  async function write(request: () => Promise<void>) {
    loading.current?.abort();
    writes.current += 1;
    setWriteError("");
    try {
      await request();
    } finally {
      writes.current -= 1;
      refresh();
    }
  }

  function reportFailure(text: string, error: unknown) {
    setWriteError(`${text} ${householdErrorMessage(error, "Tekrar dene.")}`);
  }

  /** Resolves to false when the item was not saved. */
  async function add(name: string) {
    // The failed request may have reached the server, so the same name is sent again with its ID.
    const id = failedAdd.current?.name === name ? failedAdd.current.id : crypto.randomUUID();
    const item: ShoppingItem = { id, name, addedBy: memberId, checked: false, checkedBy: null };
    setAdding((current) => [item, ...current]);
    try {
      await write(() => addShoppingItem(householdId, id, name));
      failedAdd.current = null;
      setSaved((current) => current && [item, ...current.filter((other) => other.id !== id)]);
      return true;
    } catch (error) {
      failedAdd.current = { id, name };
      reportFailure(`“${name}” eklenmedi.`, error);
      return false;
    } finally {
      setAdding((current) => current.filter((other) => other !== item));
    }
  }

  async function setChecked(item: ShoppingItem, checked: boolean) {
    setChecking((current) => new Map(current).set(item.id, checked));
    // Changes to one item are sent in order, so the last tap wins.
    const earlier = lastCheck.current.get(item.id) ?? Promise.resolve();
    const request = earlier.catch(() => undefined).then(() => setShoppingItemChecked(householdId, item.id, checked));
    lastCheck.current.set(item.id, request);
    try {
      await write(() => request);
      setSaved((current) => current?.map((other) => other.id === item.id
        ? { ...other, checked, checkedBy: !checked ? null : other.checked ? other.checkedBy : memberId } : other));
    } catch (error) {
      reportFailure(`“${item.name}” için değişiklik kaydedilmedi.`, error);
    } finally {
      if (lastCheck.current.get(item.id) === request) {
        lastCheck.current.delete(item.id);
        setChecking((current) => {
          const next = new Map(current);
          next.delete(item.id);
          return next;
        });
      }
    }
  }

  async function remove(item: ShoppingItem) {
    setDeleting((current) => new Set(current).add(item.id));
    try {
      await write(() => deleteShoppingItems(householdId, [item.id], false));
      setSaved((current) => current?.filter((other) => other.id !== item.id));
    } catch (error) {
      reportFailure(`“${item.name}” silinmedi.`, error);
    } finally {
      setDeleting((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  }

  /** Rejects when nothing was removed. */
  async function removeChecked(items: ShoppingItem[]) {
    const ids = new Set(items.map((item) => item.id));
    await write(() => deleteShoppingItems(householdId, [...ids], true));
    setSaved((current) => current?.filter((item) => !ids.has(item.id)));
  }

  const savedIds = new Set(saved?.map((item) => item.id));
  const items = saved && [...adding.filter((item) => !savedIds.has(item.id)), ...saved]
    .filter((item) => !deleting.has(item.id))
    .map((item) => {
      const checked = checking.get(item.id);
      return checked === undefined || checked === item.checked ? item : { ...item, checked, checkedBy: checked ? memberId : null };
    });

  return { items, isAdding: (item: ShoppingItem) => adding.includes(item), loadError, writeError, refresh, add, setChecked, remove, removeChecked };
}
