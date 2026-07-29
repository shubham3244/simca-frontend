import { apiClient } from '../../../api/apiClient';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

export interface ShopSummary {
  id:    string;
  name:  string;
  /** Body-shop inbox — used to prefill the Work Order send recipient. Null when
   *  the shop has no email on file yet. */
  email: string | null;
  /** Number of jobs (claims) this shop has handled. The list arrives sorted by
   *  this desc so the picker surfaces the most-used shops first (preferred-shop
   *  suggestion — Julie 2026-07-10). */
  jobCount: number;
  /** Preferred-vendor ranking: > 0 = preferred (shown with a marker, sorted to
   *  the top), < 0 = avoided (sorted last), 0 = neutral. */
  priority: number;
}

/** One nearest-first row from GET /shops/nearby. `network` is null in v1 —
 *  the shop↔carrier network relation doesn't exist yet. */
export interface NearbyShop {
  id:         string;
  code:       string;
  name:       string;
  address:    string | null;
  city:       string | null;
  province:   string | null;
  postalCode: string | null;
  phone:      string | null;
  priority:   number;
  /** Straight-line km from the geocoded customer location (1 decimal). */
  distanceKm: number;
  network:    'in' | 'out' | 'preferred' | null;
}

export interface NearbyShopsResult {
  /** What the search actually anchored on (Google's formatted match) — shown
   *  to the CSR so a mis-geocode is visible, never silent. */
  anchor:          string;
  radiusKm:        number;
  items:           NearbyShop[];
  /** Set when items is empty: distance to the closest shop BEYOND the radius
   *  (the rural recovery CTA). */
  nearestBeyondKm: number | null;
}

export const shopsApi = {
  async list(): Promise<ShopSummary[]> {
    const env = await apiClient.get<Envelope<{ items: ShopSummary[] }>>('/shops');
    return env.data.items;
  },

  /**
   * Shop locator: rank shops nearest-first around a free-text customer
   * location (postal code / "city, province" / full address — geocoded
   * server-side, cached by query). Throws with statusCode 422 when the
   * location can't be geocoded (the picker's "couldn't locate" state) and
   * 5xx when the lookup service itself is down.
   */
  async nearby(near: string, radiusKm = 25): Promise<NearbyShopsResult> {
    const qs = new URLSearchParams({ near, radiusKm: String(radiusKm) });
    const env = await apiClient.get<Envelope<NearbyShopsResult>>(`/shops/nearby?${qs}`);
    return env.data;
  },
};
