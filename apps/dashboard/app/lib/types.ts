export interface PlanLimits {
  maxAccounts: number;
  maxMessagesPerMonth: number | null;
  maxContacts: number;
  maxPendingScheduled?: number | null;
  maxStatusPostsPerMonth?: number | null;
  maxGroupPostsPerMonth?: number | null;
}

export interface Plan {
  code: string;
  name: string;
  description?: string | null;
  priceMinor: number;
  currency: string;
  interval: string;
  limits: PlanLimits;
  features: string[];
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  timezone: string;
  country: string;
  planCode: string;
}

export interface Usage {
  periodStart: string;
  periodEnd: string;
  messagesSent: number;
  pendingScheduled: number;
  statusPostsThisMonth: number;
  groupPostsThisMonth: number;
  accounts: number;
  contacts: number;
}

export interface MeResponse {
  user: { id: string; name: string; email: string; emailVerified: boolean; image: string | null };
  workspaces: Array<{ id: string; name: string; timezone: string; role: string; planCode: string }>;
  activeWorkspaceId: string;
  role: "owner" | "admin" | "member";
  workspace: WorkspaceSummary;
  plan: { code: string; name: string; limits: PlanLimits; features: string[] };
  usage: Usage;
}

export interface Account {
  id: string;
  workspaceId: string;
  label: string;
  phone: string | null;
  gatewayTenantId: string;
  status: string;
  deviceJid: string | null;
  lastError: string | null;
  pacingSeconds: number;
  lastSentAt: string | null;
  connectedAt: string | null;
  lastSeenAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Contact {
  id: string;
  workspaceId: string;
  phone: string;
  name: string | null;
  email: string | null;
  consentSource: string | null;
  notes: string | null;
  optedOut: boolean;
  optedOutAt: string | null;
  optOutReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WaGroup {
  id: string;
  subject: string;
  desc?: string | null;
  participantCount?: number;
}

export interface WaContact {
  id: string;
  name?: string | null;
  notify?: string | null;
  verifiedName?: string | null;
}

export interface ScheduledItem {
  id: string;
  accountId: string;
  contactId: string | null;
  toPhone: string;
  body: string | null;
  mediaAssetId: string | null;
  mediaKind: string | null;
  mediaMime: string | null;
  mediaFilename: string | null;
  mediaSize: number | null;
  scheduledFor: string;
  timezone: string;
  status: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  canceledAt: string | null;
  failureReason: string | null;
  failureCode: string | null;
  accountLabel: string | null;
  accountStatus: string | null;
  contactName: string | null;
  contactOptedOut: boolean | null;
  jobStatus: string | null;
  jobAttempts: number | null;
  jobMaxAttempts: number | null;
  jobNextAttemptAt: string | null;
  jobLastError: string | null;
  jobLastErrorCode: string | null;
  jobOutcome: string | null;
  jobGatewayMessageId: string | null;
}

export interface StatusMeta {
  recipients?: string[] | null;
  backgroundColor?: string | null;
  font?: number | null;
}

export interface StatusItem {
  id: string;
  jobStatus?: string | null;
  jobOutcome?: string | null;
  accountId: string;
  accountLabel: string | null;
  accountPhone: string | null;
  body: string | null;
  mediaKind: string | null;
  mediaMime: string | null;
  mediaFilename: string | null;
  mediaSize: number | null;
  hasMedia: boolean;
  statusMeta: StatusMeta | null;
  scheduledFor: string;
  timezone: string;
  status: string;
  source: string;
  sentAt: string | null;
  canceledAt: string | null;
  failureReason: string | null;
  failureCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StatusesResponse {
  items: StatusItem[];
  total: number;
  limit: number;
  offset: number;
  counts: {
    all: number;
    published: number;
    scheduled: number;
    attention: number;
  };
}

export interface MessageRow {
  id: string;
  accountId: string;
  scheduledMessageId: string | null;
  direction: "outbound" | "inbound";
  toPhone: string;
  fromPhone: string | null;
  waMessageId: string | null;
  kind: string;
  body: string | null;
  status: string;
  error: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  accountLabel: string | null;
}

export interface OverviewResponse {
  workspace: WorkspaceSummary;
  plan: { code: string; name: string; limits: PlanLimits };
  usage: Usage;
  quota: {
    monthly: { used: number; limit: number | null; remaining: number | null };
    statusPosts: { used: number; limit: number | null };
    groupPosts: { used: number; limit: number | null };
    queued: { used: number; limit: number | null };
    accounts: { used: number; limit: number };
    contacts: { used: number; limit: number };
  };
  counts: {
    accounts: number;
    connectedAccounts: number;
    scheduled: number;
    processing: number;
    paused: number;
    upcoming: number;
    failed: number;
    unknown: number;
    sentThisMonth: number;
    delivered: number;
    read: number;
    inboundThisMonth: number;
  };
  accounts: Array<{
    id: string;
    label: string;
    phone: string | null;
    status: string;
    lastError: string | null;
    deviceJid: string | null;
    pacingSeconds: number;
    connectedAt: string | null;
    lastSeenAt: string | null;
  }>;
  upcoming: { items: ScheduledItem[]; total: number };
  recentMessages: Array<{
    id: string;
    direction: string;
    toPhone: string;
    fromPhone: string | null;
    body: string | null;
    kind: string;
    status: string;
    createdAt: string;
    accountLabel: string | null;
  }>;
  activity?: Array<{
    date: string;
    sent: number;
    delivered: number;
    replies: number;
    failed: number;
  }>;
}

export interface PaymentRow {
  id: string;
  reference: string;
  planCode: string;
  amountMinor: number;
  currency: string;
  status: string;
  channel: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface BillingResponse {
  plan: {
    code: string;
    name: string;
    priceMinor: number;
    currency: string;
    interval: string;
    limits: PlanLimits;
    features: string[];
  };
  subscription: {
    planCode: string;
    status: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    recurring: boolean;
  } | null;
  usage: Usage;
  quota: {
    messages: { used: number; limit: number | null };
    statusPosts: { used: number; limit: number | null };
    groupPosts: { used: number; limit: number | null };
    accounts: { used: number; limit: number };
    contacts: { used: number; limit: number };
    queued: { used: number; limit: number | null };
  };
  payments: PaymentRow[];
  plans: Plan[];
  paystackConfigured: boolean;
}

export interface Member {
  id: string;
  userId: string;
  role: "owner" | "admin" | "member";
  createdAt: string;
  name: string;
  email: string;
  image: string | null;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
  inviteUrl: string;
}

export interface MembersResponse {
  members: Member[];
  invites: PendingInvite[];
  me: { userId: string; role: string };
}

export interface AuditEntry {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
}

export interface MediaAssetInfo {
  id: string;
  filename: string;
  mimeType: string;
  kind: string;
  size: number;
  createdAt?: string;
}

export interface InviteDetails {
  invite: {
    workspaceName: string;
    inviterName: string;
    email: string;
    role: string;
    expired: boolean;
    accepted: boolean;
    expiresAt: string;
    emailMatches: boolean;
  };
  currentUser: { id: string; email: string; name: string };
}
