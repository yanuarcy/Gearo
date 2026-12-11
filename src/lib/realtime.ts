"use client";

import { useEffect, useRef } from "react";
import { sb } from "./supabase";

/** Calls onChange (debounced) when work orders or their items change, so the desk sees the mechanic's check right away. */
export function useWorkOrderLive(onChange: () => void, workOrderId?: string) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      clearTimeout(t);
      t = setTimeout(() => cb.current(), 250);
    };
    const name = `wo-${workOrderId ?? "all"}-${Math.random().toString(36).slice(2, 8)}`;
    const ch = sb()
      .channel(name)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "work_orders", ...(workOrderId ? { filter: `id=eq.${workOrderId}` } : {}) },
        fire,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "work_order_items", ...(workOrderId ? { filter: `work_order_id=eq.${workOrderId}` } : {}) },
        fire,
      )
      .subscribe();
    return () => {
      clearTimeout(t);
      void sb().removeChannel(ch);
    };
  }, [workOrderId]);
}
