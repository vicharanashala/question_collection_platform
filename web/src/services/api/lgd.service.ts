import { request } from '@/services/http'

// ─── LGD / Location API ───────────────────────────────────────────────────

export interface LgdState {
  code: string;
  name: string;
}
export interface LgdDistrict {
  code: string;
  name: string;
  stateCode: string;
}
export interface LgdSubDistrict {
  code: string;
  name: string;
  districtCode: string;
}
export interface LgdVillage {
  code: string;
  name: string;
  blockCode: string;
}
export interface LgdKvk {
  code: string;
  name: string;
  address: string;
  districtCode: string;
  stateCode: string;
}

// The server may retry a slow upstream for up to 25 s, so location lookups get a longer timeout.
const LGD_TIMEOUT_MS = 30_000;
const lgdResponses = new Map<string, Promise<unknown>>();

// Location lists rarely change: each list is fetched once per session and concurrent callers share
// the request. Failed or empty responses are dropped so the next attempt asks the server again.
function cachedLgdRequest<T>(
  path: string,
  isEmpty: (data: T) => boolean,
): Promise<T> {
  const existing = lgdResponses.get(path) as Promise<T> | undefined;
  if (existing) return existing;

  const pending = request<T>(path, {}, false, LGD_TIMEOUT_MS).then(
    (data) => {
      if (isEmpty(data)) lgdResponses.delete(path);
      return data;
    },
    (err: unknown) => {
      lgdResponses.delete(path);
      throw err;
    },
  );
  lgdResponses.set(path, pending);
  return pending;
}

export const lgdApi = {
  getStates: () =>
    cachedLgdRequest<{ states: LgdState[] }>(
      "/lgd/states",
      (d) => !d.states?.length,
    ),

  getDistricts: (stateCode: string) =>
    cachedLgdRequest<{ districts: LgdDistrict[] }>(
      `/lgd/districts?stateCode=${encodeURIComponent(stateCode)}`,
      (d) => !d.districts?.length,
    ),

  getSubDistricts: (districtCode: string) =>
    cachedLgdRequest<{ subdistricts: LgdSubDistrict[] }>(
      `/lgd/subdistricts?districtCode=${encodeURIComponent(districtCode)}`,
      (d) => !d.subdistricts?.length,
    ),

  getVillages: (blockCode: string) =>
    cachedLgdRequest<{ villages: LgdVillage[] }>(
      `/lgd/villages?blockCode=${encodeURIComponent(blockCode)}`,
      (d) => !d.villages?.length,
    ),

  getKvks: (districtCode: string) =>
    request<{ kvks: LgdKvk[] }>(
      `/lgd/kvks?districtCode=${districtCode}`,
      {},
      false,
    ),
};
