import { apiClient } from '../../../api/apiClient';
import { env } from '../../../config/env';
import type {
  CustomerClaimDetail,
  CustomerClaimSummary,
} from '../types/customer-claim.types';
import type { ClaimWizardValues } from '../types/claim-wizard.types';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

interface IntakeResponse {
  id:           string;
  referenceNo:  string;
  submittedAt:  string;
  status:       'SUBMITTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  vehicleLabel: string;
}

function mapWizardToIntakeBody(values: ClaimWizardValues, actorEmail: string) {
  return {
    firstName:     values.firstName,
    lastName:      values.lastName,
    email:         actorEmail || values.email,
    phone:         values.phone,
    driverLicense: values.driverLicense || undefined,
    streetAddress: values.streetAddress || undefined,
    city:          values.city          || undefined,
    provinceState: values.provinceState || undefined,
    postalCode:    values.postalCode    || undefined,
    vehicleYear:    Number(values.vehicleYear),
    vehicleMake:    values.vehicleMake,
    vehicleModel:   values.vehicleModel,
    vehicleColor:   values.vehicleColor || undefined,
    vehicleVin:     values.vehicleVin,
    vehicleOdometer: values.vehicleOdometer ? Number(values.vehicleOdometer) : undefined,
    dateOfLoss:        new Date(values.dateOfLoss).toISOString(),
    causeOfDamage:     values.causeOfDamage,
    damageDescription: values.damageDescription,
    insuranceCompany:  values.insuranceCompany,
    policyNumber:      values.policyNumber,
    claimNumber:       values.claimNumber || undefined,
  };
}

async function uploadOne(claimId: string, file: File): Promise<void> {
  const fd = new FormData();
  fd.append('file', file);
  // apiClient currently JSON-stringifies bodies; for multipart we use fetch directly.
  const res = await fetch(`${env.API_BASE_URL}/my/claims/${claimId}/documents`, {
    method:      'POST',
    body:        fd,
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => undefined);
    throw err ?? { statusCode: res.status, error: 'Upload failed', message: 'Document upload failed' };
  }
}

export const myClaimsApi = {
  /** Submit the wizard payload + upload all attached files. Resolves with the new claim id + referenceNo. */
  async intake(
    values: ClaimWizardValues,
    actorEmail: string,
    files: { damage: File[]; supporting: File[] },
  ): Promise<IntakeResponse> {
    const body = mapWizardToIntakeBody(values, actorEmail);
    const env_ = await apiClient.post<Envelope<IntakeResponse>>('/claims/intake', body);
    const claim = env_.data;

    // Best-effort doc uploads. If any single one fails, surface the error but
    // the claim itself is already saved (user can re-upload from MyClaims).
    for (const file of [...files.damage, ...files.supporting]) {
      await uploadOne(claim.id, file);
    }

    return claim;
  },

  async list(): Promise<CustomerClaimSummary[]> {
    const env_ = await apiClient.get<Envelope<CustomerClaimSummary[]>>('/my/claims');
    return env_.data;
  },

  async findOne(id: string): Promise<CustomerClaimDetail> {
    const env_ = await apiClient.get<Envelope<CustomerClaimDetail>>(`/my/claims/${id}`);
    return env_.data;
  },
};
