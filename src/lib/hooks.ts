"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./client";
import type { Paginated } from "@/types";

export interface ListState<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

type ParamValue = string | number | undefined | null;

export function useList<T>(
  endpoint: string,
  params: Record<string, ParamValue> = {},
): ListState<T> {
  const [data, setData] = useState<T[]>([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const key = JSON.stringify(params);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const qs = new URLSearchParams();
    const parsed = JSON.parse(key) as Record<string, ParamValue>;
    for (const [k, v] of Object.entries(parsed)) {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    }

    api
      .get<Paginated<T>>(`${endpoint}?${qs.toString()}`)
      .then((res) => {
        if (!active) return;
        setData(res.data);
        setMeta({
          page: res.page,
          pageSize: res.pageSize,
          total: res.total,
          totalPages: res.totalPages,
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [endpoint, key, nonce]);

  return { ...meta, data, loading, error, reload };
}

/** Load an "all=1" option list (for dropdowns). */
export function useOptions<T>(endpoint: string, enabled = true): T[] {
  const [options, setOptions] = useState<T[]>([]);

  useEffect(() => {
    if (!enabled) {
      setOptions([]);
      return;
    }
    let active = true;
    const separator = endpoint.includes("?") ? "&" : "?";
    api
      .get<T[]>(`${endpoint}${separator}all=1`)
      .then((res) => {
        if (active) setOptions(res);
      })
      .catch(() => {
        if (active) setOptions([]);
      });
    return () => {
      active = false;
    };
  }, [endpoint, enabled]);

  return options;
}

/** Simple one-shot fetch for non-paginated endpoints (e.g. reports). */
export function useFetch<T>(url: string | null): { data: T | null; loading: boolean; error: string | null; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!url) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .get<T>(url)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [url, nonce]);

  return { data, loading, error, reload: () => setNonce((n) => n + 1) };
}
