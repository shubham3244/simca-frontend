import { apiClient } from '../../../api/apiClient';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

// DEFAULT was removed 2026-07-20 — an INSURER rule is the top of the hierarchy now.
export type RuleScope = 'INSURER' | 'SHOP_GROUP' | 'SHOP_LOCATION';
export type GroupKind = 'BELRON' | 'NOVUS' | 'ISP' | 'OTHER';

export interface RuleRef {
  id: string;
  code: string;
  name: string;
}

/** A rule referenced as a parent — rules have name + scope, no code. */
export interface ParentRef {
  id: string;
  name: string;
  scope: RuleScope;
}

export interface PricingRuleSummary {
  id: string;
  scope: RuleScope;
  name: string;
  version: number;
  active: boolean;
  country: string | null;
  insurer: RuleRef | null;
  group: RuleRef | null;
  shop: RuleRef | null;
  parentId: string | null;
  parent: ParentRef | null;
  updatedAt: string;
}

export interface PricingRuleDetail extends PricingRuleSummary {
  /** Parsed RuleConfigJson body — glass discounts, labour, kits, calibration,
   *  repair, moulding/hardware, admin fees, tax. Shape is intentionally open
   *  (partial overrides for non-DEFAULT scopes). */
  config: Record<string, unknown>;
}

export interface GroupSummary {
  id: string;
  code: string;
  name: string;
  kind: GroupKind;
  country: string | null;
  active: boolean;
  shopCount: number;
  ruleCount: number;
  createdAt: string;
}

/** A shop as a group member / assignable option. */
export interface ShopRef {
  id: string;
  code: string;
  name: string;
  groupId: string | null;
}

export interface GroupDetail extends GroupSummary {
  shops: Array<{ id: string; code: string; name: string }>;
}

export interface CreateGroupInput {
  code: string;
  name: string;
  kind: GroupKind;
  country?: string;
}

export interface UpdateGroupInput {
  code?: string;
  name?: string;
  kind?: GroupKind;
  /** A country code, or null to clear it. */
  country?: string | null;
  active?: boolean;
}

export interface RuleMeta {
  insurers: RuleRef[];
  groups: Array<RuleRef & { kind: GroupKind }>;
  shops: RuleRef[];
  rules: Array<{ id: string; name: string; scope: RuleScope }>;
}

/** The effective rule a claim at a shop + insurer would resolve to. */
export interface PreviewResult {
  shop: { id: string; code: string; name: string };
  group: { id: string; name: string } | null;
  rule: { id: string; version: number; name: string } | null;
  config: Record<string, unknown>;
}

export interface ListRulesParams {
  scope?: RuleScope;
  insurerId?: string;
  groupId?: string;
  shopId?: string;
}

export interface CreatePricingRuleInput {
  scope: RuleScope;
  insurerId?: string;
  groupId?: string;
  shopId?: string;
  parentId?: string;
  country?: string;
  name: string;
  config: Record<string, unknown>;
}

export interface UpdatePricingRuleInput {
  name?: string;
  active?: boolean;
  /** A country code, or null to clear it. */
  country?: string | null;
  /** A rule id to inherit from, or null to detach (make it a root rule). */
  parentId?: string | null;
  config?: Record<string, unknown>;
}

function qs(params: ListRulesParams): string {
  const sp = new URLSearchParams();
  if (params.scope) sp.set('scope', params.scope);
  if (params.insurerId) sp.set('insurerId', params.insurerId);
  if (params.groupId) sp.set('groupId', params.groupId);
  if (params.shopId) sp.set('shopId', params.shopId);
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/**
 * Admin price-rule + shop-group API. Backs the Admin › Price Rules surface.
 * Every route is ADMIN-gated on the backend (403 for non-admins), and the route
 * itself is guarded to ADMIN in the router, so a non-admin never reaches here.
 */
export const pricingRulesApi = {
  async listRules(params: ListRulesParams = {}): Promise<PricingRuleSummary[]> {
    const env = await apiClient.get<Envelope<{ items: PricingRuleSummary[] }>>(
      `/pricing-rules${qs(params)}`,
    );
    return env.data.items;
  },

  async getRule(id: string): Promise<PricingRuleDetail> {
    const env = await apiClient.get<Envelope<PricingRuleDetail>>(`/pricing-rules/${id}`);
    return env.data;
  },

  async meta(): Promise<RuleMeta> {
    const env = await apiClient.get<Envelope<RuleMeta>>('/pricing-rules/meta');
    return env.data;
  },

  /** Resolve the effective rule for a shop (+ optional insurer) — the numbers a
   *  claim there would price with, after the full hierarchy + parent merge. */
  async previewRule(shopId: string, insurerId?: string): Promise<PreviewResult> {
    const qs = new URLSearchParams({ shopId });
    if (insurerId) qs.set('insurerId', insurerId);
    const env = await apiClient.get<Envelope<PreviewResult>>(`/pricing-rules/preview?${qs.toString()}`);
    return env.data;
  },

  async createRule(input: CreatePricingRuleInput): Promise<PricingRuleDetail> {
    const env = await apiClient.post<Envelope<PricingRuleDetail>>('/pricing-rules', input);
    return env.data;
  },

  async updateRule(id: string, input: UpdatePricingRuleInput): Promise<PricingRuleDetail> {
    const env = await apiClient.patch<Envelope<PricingRuleDetail>>(`/pricing-rules/${id}`, input);
    return env.data;
  },

  async deleteRule(id: string): Promise<void> {
    await apiClient.delete<void>(`/pricing-rules/${id}`);
  },

  async listGroups(): Promise<GroupSummary[]> {
    const env = await apiClient.get<Envelope<{ items: GroupSummary[] }>>('/groups');
    return env.data.items;
  },

  async getGroup(id: string): Promise<GroupDetail> {
    const env = await apiClient.get<Envelope<GroupDetail>>(`/groups/${id}`);
    return env.data;
  },

  async createGroup(input: CreateGroupInput): Promise<GroupSummary> {
    const env = await apiClient.post<Envelope<GroupSummary>>('/groups', input);
    return env.data;
  },

  async updateGroup(id: string, input: UpdateGroupInput): Promise<GroupSummary> {
    const env = await apiClient.patch<Envelope<GroupSummary>>(`/groups/${id}`, input);
    return env.data;
  },

  async deleteGroup(id: string): Promise<void> {
    await apiClient.delete<void>(`/groups/${id}`);
  },

  /** Every shop with its current group — the assignable set for the picker. */
  async listAllShops(): Promise<ShopRef[]> {
    const env = await apiClient.get<Envelope<{ items: ShopRef[] }>>('/groups/shops');
    return env.data.items;
  },

  async setGroupShops(id: string, shopIds: string[]): Promise<GroupDetail> {
    const env = await apiClient.put<Envelope<GroupDetail>>(`/groups/${id}/shops`, { shopIds });
    return env.data;
  },
};

// ── Insurers (carriers) ─────────────────────────────────────────────────────

/** The insurer's default rule — the base layer the pricing resolver picks. */
export interface DefaultRuleRef {
  id: string;
  name: string;
  version: number;
  /** True when the config has every field needed to price a claim on its own. */
  complete: boolean;
}

/** Optional carrier identity/contact block (GB "Insurer infos" parity). */
export interface InsurerContact {
  carrierNumber: string | null;
  phone: string | null;
  billingEmail: string | null;
  contactName: string | null;
  contactPhone: string | null;
  address1: string | null;
  address2: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  note: string | null;
}

export interface InsurerSummary extends InsurerContact {
  id: string;
  code: string;
  name: string;
  country: string | null;
  active: boolean;
  /** Active pricing rules keyed to this insurer. */
  ruleCount: number;
  /** Claims attached to this insurer. */
  claimCount: number;
  /** Whether an INSURER-scope base (default) rule exists for this insurer. */
  hasDefaultRule: boolean;
  /** Which rule prices this carrier (null = none yet). */
  defaultRule: DefaultRuleRef | null;
  createdAt: string;
}

export interface InsurerDetail extends InsurerSummary {
  /** Count of active INSURER-scope rules; >1 means the highest version wins. */
  activeRuleCount: number;
}

export interface CreateInsurerInput extends Partial<Record<keyof InsurerContact, string>> {
  code: string;
  name: string;
  country?: string;
  active?: boolean;
}

export interface UpdateInsurerInput extends Partial<Record<keyof InsurerContact, string | null>> {
  code?: string;
  name?: string;
  /** A country code, or null to clear it. */
  country?: string | null;
  active?: boolean;
}

/**
 * Admin insurer (carrier) API. Backs the Admin › Insurers surface. Every route
 * is ADMIN-gated on the backend and the router, same as groups/pricing-rules.
 */
export const insurersApi = {
  async list(): Promise<InsurerSummary[]> {
    const env = await apiClient.get<Envelope<{ items: InsurerSummary[] }>>('/insurers');
    return env.data.items;
  },

  async get(id: string): Promise<InsurerDetail> {
    const env = await apiClient.get<Envelope<InsurerDetail>>(`/insurers/${id}`);
    return env.data;
  },

  async create(input: CreateInsurerInput): Promise<InsurerSummary> {
    const env = await apiClient.post<Envelope<InsurerSummary>>('/insurers', input);
    return env.data;
  },

  async update(id: string, input: UpdateInsurerInput): Promise<InsurerSummary> {
    const env = await apiClient.patch<Envelope<InsurerSummary>>(`/insurers/${id}`, input);
    return env.data;
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete<void>(`/insurers/${id}`);
  },

  /** Assign a rule as the insurer's default (another carrier's base is cloned in). */
  async setDefaultRule(id: string, ruleId: string): Promise<InsurerDetail> {
    const env = await apiClient.put<Envelope<InsurerDetail>>(`/insurers/${id}/default-rule`, { ruleId });
    return env.data;
  },
};
