import { apiClient } from '../../../api/apiClient';
import { env } from '../../../config/env';
import type {
  WorkOrderDetail,
  WorkOrderSummary,
  WorkshopJobStatus,
} from '../types/workshop.types';
import type { WorkshopClaimWizardValues } from '../types/workshop-wizard.types';

interface Envelope<T> {
  data: T;
  meta: { traceId: string; timestamp: string };
}

interface ListResponse {
  items: WorkOrderSummary[];
  total: number;
  page:  number;
  limit: number;
}

interface IntakeResponse {
  workOrderId: string;
  workOrderNo: string;
  claimId:     string;
  controlNo:   string;
  customerId:  string;
  status:      'PENDING';
}

async function uploadOne(workOrderNo: string, file: File): Promise<void> {
  // Workshop document uploads use the customer-self-service endpoint if we
  // ever build a parallel /workshop/work-orders/:id/documents — for now,
  // intake doesn't attach files server-side. They're held client-side and
  // shown to the customer; real upload wiring comes when we extend the API.
  void workOrderNo;
  void file;
}

export const workOrdersApi = {
  async list(): Promise<WorkOrderSummary[]> {
    const env_ = await apiClient.get<Envelope<ListResponse>>('/work-orders?limit=100');
    return env_.data.items;
  },

  async findOne(idOrNo: string): Promise<WorkOrderDetail> {
    // BE accepts UUID or workOrderNo. FE routes use workOrderNo.
    const env_ = await apiClient.get<Envelope<WorkOrderDetail>>(`/work-orders/${idOrNo}`);
    return env_.data;
  },

  async updateStatus(idOrNo: string, status: WorkshopJobStatus): Promise<WorkOrderDetail> {
    const env_ = await apiClient.patch<Envelope<WorkOrderDetail>>(
      `/work-orders/${idOrNo}`,
      { status },
    );
    return env_.data;
  },

  /**
   * Workshop walk-in intake — atomically creates Customer + Claim + WorkOrder.
   * Files are not yet uploaded server-side (workshop document endpoints come
   * later in B.6/B.7). We acknowledge them and discard for now.
   */
  async intake(
    values: WorkshopClaimWizardValues,
    files: { damage: File[]; supporting: File[] },
  ): Promise<IntakeResponse> {
    const body = {
      dateOfLoss:        new Date(values.dateOfLoss).toISOString(),
      causeOfDamage:     values.causeOfDamage,
      damageDescription: values.damageDescription,
      insuranceCompany:  values.insuranceCompany,
      policyNumber:      values.policyNumber,
      claimNumber:       values.claimNumber || undefined,
      firstName:         values.firstName,
      lastName:          values.lastName,
      email:             values.email,
      phone:             values.phone,
      streetAddress:     values.streetAddress || undefined,
      city:              values.city          || undefined,
      provinceState:     values.provinceState || undefined,
      postalCode:        values.postalCode    || undefined,
      vehicleYear:       Number(values.vehicleYear),
      vehicleMake:       values.vehicleMake,
      vehicleModel:      values.vehicleModel,
      vehicleLicensePlate: values.vehicleLicensePlate || undefined,
      vehicleVin:        values.vehicleVin,
      vehicleOdometer:   values.vehicleOdometer ? Number(values.vehicleOdometer) : undefined,
    };
    const envResp = await apiClient.post<Envelope<IntakeResponse>>(
      '/workshop/claims/intake',
      body,
    );
    // Files retained client-side for now (no workshop-side document endpoint yet).
    void env;
    for (const _ of [...files.damage, ...files.supporting]) {
      await uploadOne(envResp.data.workOrderNo, _);
    }
    return envResp.data;
  },
};
