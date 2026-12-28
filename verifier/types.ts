export interface ServiceAddress {
  id: string;
  label: string;
  district: string;
  detail: string;
  contactName: string;
  contactPhone: string;
}

export interface MasterSlot {
  id: string;
  date: string;
  window: string;
  category: "plumbing" | "ac" | "lock" | "appliance" | string;
  masterName: string;
  rating: number;
  available: boolean;
}

export interface RepairOrder {
  id: string;
  requestId: string;
  addressId: string;
  addressText: string;
  category: string;
  categoryLabel: string;
  slotId: string;
  slotLabel: string;
  issue: string;
  status: "scheduled" | "completed" | "cancelled";
  createdAt: string;
  cancelledAt?: string;
}

export interface HealthResponse {
  ok: boolean;
  status: "ok" | "degraded";
  dependencies: {
    orderApi: "ok" | "down";
    slotApi: "ok" | "down";
  };
}

export interface RuntimeViewportAudit {
  viewportWidth: number;
  isNarrow: boolean;
  drawerVisibleInitially: boolean;
  contrastPrimaryOnBlack: number;
  contrastLinkOnWhite: number;
  minTouchTargetPx: number;
  unhandledErrors: string[];
}
