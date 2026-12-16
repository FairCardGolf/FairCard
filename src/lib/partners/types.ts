export type PartnershipStatus = "active" | "archived";

export type PartnershipGolfer = {
  id: string;
  first_name: string;
  last_name: string;
};

export type Partnership = {
  id: string;
  clubhouse_id: string;
  name: string;
  status: PartnershipStatus;
  member_key: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  archived_reason: string | null;
  golfers: PartnershipGolfer[];
};

export type PartnershipStats = {
  total: number;
  active: number;
  uniqueGolfers: number;
};

export type DeletePartnershipPlan = {
  mode: "delete" | "archive";
  message: string;
  dependencyLabels: string[];
};

export type PartnershipConflict = {
  golferId: string;
  golferName: string;
  partnershipIds: string[];
  partnershipNames: string[];
};

export type PartnershipCapacityIssue = {
  partnershipId: string;
  partnershipName: string;
  memberCount: number;
  maxGroupSize: number;
};

export type PartnerPairingPreview = {
  ok: boolean;
  conflicts: PartnershipConflict[];
  capacityIssues: PartnershipCapacityIssue[];
  groups: Array<{
    partnershipId: string | null;
    partnershipName: string | null;
    golferIds: string[];
    golferNames: string[];
  }>;
  unassignedGolferIds: string[];
  message?: string;
};
