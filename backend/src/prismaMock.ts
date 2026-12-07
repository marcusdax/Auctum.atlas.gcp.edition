/**
 * In-memory PrismaClient mock for AI Studio (when PostgreSQL / DATABASE_URL is absent).
 * Supports standard Prisma CRUD, filtering, sorting, relations, transactions,
 * aggregations, and groupBy across all schema models.
 */
import { randomUUID } from 'node:crypto';

type Row = Record<string, any>;

interface RelationDef {
  type: 'one' | 'many';
  target: string;
  fk: string; // foreign key on source (for 'one') or target (for 'many')
  pk?: string; // referenced key (defaults to 'id')
}

const RELATIONS: Record<string, Record<string, RelationDef>> = {
  user: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    leads: { type: 'many', target: 'lead', fk: 'assignedToUserId' },
    jobs: { type: 'many', target: 'job', fk: 'createdByUserId' },
  },
  company: {
    users: { type: 'many', target: 'user', fk: 'companyId' },
    leads: { type: 'many', target: 'lead', fk: 'companyId' },
    jobs: { type: 'many', target: 'job', fk: 'companyId' },
    estimates: { type: 'many', target: 'estimate', fk: 'companyId' },
    calendarEvents: { type: 'many', target: 'calendarEvent', fk: 'companyId' },
    feedPosts: { type: 'many', target: 'feedPost', fk: 'companyId' },
    documents: { type: 'many', target: 'document', fk: 'companyId' },
    notifications: { type: 'many', target: 'notification', fk: 'companyId' },
    integrations: { type: 'many', target: 'integration', fk: 'companyId' },
    stormEvents: { type: 'many', target: 'stormEvent', fk: 'companyId' },
    priceDatabaseEntries: { type: 'many', target: 'priceDatabaseEntry', fk: 'companyId' },
    materialOrders: { type: 'many', target: 'materialOrder', fk: 'companyId' },
    subcontractors: { type: 'many', target: 'subcontractor', fk: 'companyId' },
    changeOrders: { type: 'many', target: 'changeOrder', fk: 'companyId' },
    marketingCampaigns: { type: 'many', target: 'marketingCampaign', fk: 'companyId' },
    marketingPieces: { type: 'many', target: 'marketingPiece', fk: 'companyId' },
  },
  lead: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    assignedTo: { type: 'one', target: 'user', fk: 'assignedToUserId' },
    stormEvent: { type: 'one', target: 'stormEvent', fk: 'stormEventId' },
    job: { type: 'one', target: 'job', fk: 'jobId' },
    marketingPiece: { type: 'one', target: 'marketingPiece', fk: 'marketingPieceId' },
  },
  job: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    lead: { type: 'one', target: 'lead', fk: 'id', pk: 'jobId' },
    createdBy: { type: 'one', target: 'user', fk: 'createdByUserId' },
    assignedUsers: { type: 'many', target: 'jobAssignee', fk: 'jobId' },
    estimates: { type: 'many', target: 'estimate', fk: 'jobId' },
    calendarEvents: { type: 'many', target: 'calendarEvent', fk: 'jobId' },
    feedPosts: { type: 'many', target: 'feedPost', fk: 'jobId' },
    documents: { type: 'many', target: 'document', fk: 'jobId' },
    materialOrders: { type: 'many', target: 'materialOrder', fk: 'jobId' },
    changeOrders: { type: 'many', target: 'changeOrder', fk: 'jobId' },
    subcontractorAssignments: { type: 'many', target: 'subcontractorAssignment', fk: 'jobId' },
    qcRuns: { type: 'many', target: 'jobQcRun', fk: 'jobId' },
    passport: { type: 'one', target: 'jobPassport', fk: 'id', pk: 'jobId' },
  },
  jobAssignee: {
    job: { type: 'one', target: 'job', fk: 'jobId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  estimate: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    job: { type: 'one', target: 'job', fk: 'jobId' },
    items: { type: 'many', target: 'estimateItem', fk: 'estimateId' },
    changeOrders: { type: 'many', target: 'changeOrder', fk: 'estimateId' },
  },
  estimateItem: {
    estimate: { type: 'one', target: 'estimate', fk: 'estimateId' },
  },
  changeOrder: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    job: { type: 'one', target: 'job', fk: 'jobId' },
    estimate: { type: 'one', target: 'estimate', fk: 'estimateId' },
    approvedBy: { type: 'one', target: 'user', fk: 'approvedById' },
  },
  calendarEvent: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    job: { type: 'one', target: 'job', fk: 'jobId' },
    createdBy: { type: 'one', target: 'user', fk: 'createdByUserId' },
    assignees: { type: 'many', target: 'calendarEventAssignee', fk: 'eventId' },
    reminders: { type: 'many', target: 'eventReminder', fk: 'eventId' },
  },
  calendarEventAssignee: {
    event: { type: 'one', target: 'calendarEvent', fk: 'eventId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  eventReminder: {
    event: { type: 'one', target: 'calendarEvent', fk: 'eventId' },
  },
  feedPost: {
    job: { type: 'one', target: 'job', fk: 'jobId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
    company: { type: 'one', target: 'company', fk: 'companyId' },
    parent: { type: 'one', target: 'feedPost', fk: 'parentPostId' },
    replies: { type: 'many', target: 'feedPost', fk: 'parentPostId' },
    attachments: { type: 'many', target: 'feedAttachment', fk: 'postId' },
    mentions: { type: 'many', target: 'feedMention', fk: 'postId' },
  },
  feedAttachment: {
    post: { type: 'one', target: 'feedPost', fk: 'postId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
    company: { type: 'one', target: 'company', fk: 'companyId' },
  },
  feedMention: {
    post: { type: 'one', target: 'feedPost', fk: 'postId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  document: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    job: { type: 'one', target: 'job', fk: 'jobId' },
    uploadedBy: { type: 'one', target: 'user', fk: 'uploadedByUserId' },
  },
  notification: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  integration: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
  },
  stormEvent: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    leads: { type: 'many', target: 'lead', fk: 'stormEventId' },
  },
  priceDatabaseEntry: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
  },
  subcontractor: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    assignments: { type: 'many', target: 'subcontractorAssignment', fk: 'subcontractorId' },
  },
  subcontractorAssignment: {
    job: { type: 'one', target: 'job', fk: 'jobId' },
    subcontractor: { type: 'one', target: 'subcontractor', fk: 'subcontractorId' },
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  materialOrder: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    job: { type: 'one', target: 'job', fk: 'jobId' },
    items: { type: 'many', target: 'materialOrderItem', fk: 'materialOrderId' },
    orderedBy: { type: 'one', target: 'user', fk: 'orderedByUserId' },
  },
  materialOrderItem: {
    order: { type: 'one', target: 'materialOrder', fk: 'materialOrderId' },
  },
  fieldSpace: {
    follows: { type: 'many', target: 'fieldSpaceFollow', fk: 'spaceId' },
    posts: { type: 'many', target: 'fieldSocialPost', fk: 'spaceId' },
    liveSessions: { type: 'many', target: 'fieldLiveSession', fk: 'spaceId' },
  },
  fieldSpaceFollow: {
    space: { type: 'one', target: 'fieldSpace', fk: 'spaceId' },
  },
  fieldSocialPost: {
    space: { type: 'one', target: 'fieldSpace', fk: 'spaceId' },
    replies: { type: 'many', target: 'fieldSocialReply', fk: 'postId' },
    keeps: { type: 'many', target: 'fieldSocialKeep', fk: 'postId' },
  },
  fieldSocialReply: {
    post: { type: 'one', target: 'fieldSocialPost', fk: 'postId' },
  },
  fieldSocialKeep: {
    post: { type: 'one', target: 'fieldSocialPost', fk: 'postId' },
  },
  fieldLiveSession: {
    space: { type: 'one', target: 'fieldSpace', fk: 'spaceId' },
  },
  fieldJob: {
    assignments: { type: 'many', target: 'fieldAssignment', fk: 'fieldJobId' },
  },
  fieldAssignment: {
    fieldJob: { type: 'one', target: 'fieldJob', fk: 'fieldJobId' },
  },
  marketingCampaign: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    pieces: { type: 'many', target: 'marketingPiece', fk: 'campaignId' },
  },
  marketingPiece: {
    company: { type: 'one', target: 'company', fk: 'companyId' },
    campaign: { type: 'one', target: 'marketingCampaign', fk: 'campaignId' },
    leads: { type: 'many', target: 'lead', fk: 'marketingPieceId' },
  },
  jobQcRun: {
    job: { type: 'one', target: 'job', fk: 'jobId' },
  },
  jobPassport: {
    job: { type: 'one', target: 'job', fk: 'jobId' },
  },
};

const MODEL_DEFAULTS: Record<string, () => Row> = {
  company: () => ({ subscriptionTier: 'Starter', settings: {} }),
  user: () => ({ isActive: true }),
  lead: () => ({ status: 'NEW' }),
  job: () => ({ status: 'ACTIVE', phase: 'INSPECTION' }),
  estimate: () => ({ totalCost: 0, totalPrice: 0, status: 'DRAFT' }),
  estimateItem: () => ({ sortOrder: 0 }),
  changeOrder: () => ({ status: 'PENDING' }),
  calendarEvent: () => ({ eventType: 'OTHER', allDay: false }),
  eventReminder: () => ({ type: 'NOTIFICATION' }),
  feedPost: () => ({ isSystem: false, data: {} }),
  document: () => ({ metadata: {} }),
  notification: () => ({ isRead: false }),
  integration: () => ({ status: 'PENDING' }),
  stormEvent: () => ({ source: 'MANUAL', metadata: {} }),
  materialOrder: () => ({ status: 'PENDING' }),
  aIProvider: () => ({ kind: 'remote', enabled: true, priority: 100, models: [], limits: {}, health: {} }),
  aIUsage: () => ({ purpose: 'chat', promptTokens: 0, completionTokens: 0, totalTokens: 0, latencyMs: 0, status: 'SUCCESS', fallback: false }),
  aISetting: () => ({ id: 'global', routing: {}, features: {} }),
  fieldQueueItem: () => ({ status: 'QUEUED', position: 0 }),
  fieldOperatorProfile: () => ({ w9Status: 'UNSUBMITTED', tools: [], serviceRadiusKm: 50, devicePaired: false }),
  fieldEvidencePacket: () => ({ consentMethod: 'IN_APP_SIGNATURE', tier: 5, sealState: 'EARNED', demo: true, sealedAt: new Date() }),
  fieldSpace: () => ({ roleLabel: 'Territory' }),
  fieldSocialPost: () => ({ kind: 'NOTE', mediaUrls: [] }),
  fieldLiveSession: () => ({ status: 'LIVE', transport: 'FRAME_RELAY', viewerCount: 1, startedAt: new Date() }),
  fieldDevice: () => ({ platform: 'ANDROID', revoked: false, pairedAt: new Date(), lastSeenAt: new Date() }),
  fieldMediaObject: () => ({ redaction: 'NONE' }),
  fieldArrival: () => ({ arrivedAt: new Date() }),
  fieldPayout: () => ({ feeCents: 0, status: 'REQUESTED', requestedAt: new Date() }),
  fieldSyncEvent: () => ({ status: 'PENDING', bytesSent: 0, bytesRecv: 0, startedAt: new Date() }),
  fieldJob: () => ({ sealState: 'PENDING', tier: 1, badgesJson: [], gatesJson: [] }),
  fieldAssignment: () => ({ status: 'OFFERED', offeredAt: new Date() }),
  marketingPiece: () => ({ body: '', cta: '', design: {}, scanCount: 0 }),
  jobQcRun: () => ({ status: 'DRAFT', items: [], score: 0 }),
  jobPassport: () => ({ enabled: false, privacy: 'STREET_ONLY', version: 1 }),
  noaaBulletin: () => ({ severity: 'Severe', urgency: 'Immediate', source: 'NOAA_CAP_V12', status: 'ACTIVE', effectiveAt: new Date(), payload: {} }),
  scoutSpatialPacket: () => ({ edition: 'scout', recordsJson: [], slopesJson: [], squares: 0, areaSqFt: 0, orderSquares: 0, waste: 0.12, pitch: '6/12', material: 'Class 4 Impact Architectural Shingle', ridgeLf: 0, hipLf: 0, eaveLf: 0, head: 'monocular-depth-v2', delegate: 'WebGPU', stride: '4-slope-quad', payoutUsd: 15, escrowFloorUsd: 15, hailHitsTotal: 0, chainVerified: true, atlasFiled: false }),
  contractorProposal: () => ({ lineItemsJson: [], subtotal: 0, platformFeeRate: 0.025, platformFee: 0, total: 0, status: 'SENT' }),
  statutoryLienWaiver: () => ({ waiverType: 'TX_53_284_B', statuteCitation: 'Texas Property Code §53.284(b)', throughDate: new Date(), paidAmount: 0, issuedAt: new Date() }),
  contractorWorkOrder: () => ({ trade: 'Roofing & Envelope', status: 'DISPATCHED', priority: 'HIGH', payoutUsd: 0 }),
  contractorInvoice: () => ({ subtotal: 0, platformFee: 0, total: 0, status: 'ISSUED', lineItemsJson: [] }),
};

function isPlainObject(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
}

function toTimestamp(v: unknown): number | null {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' || typeof v === 'number') {
    const t = new Date(v).getTime();
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (a instanceof Date || b instanceof Date) {
    return (toTimestamp(a) ?? 0) - (toTimestamp(b) ?? 0);
  }
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

function normalizeModelName(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1);
}

export function createPrismaMock() {
  const tables = new Map<string, Row[]>();

  const getRows = (model: string): Row[] => {
    const key = normalizeModelName(model);
    let list = tables.get(key);
    if (!list) {
      list = [];
      tables.set(key, list);
    }
    return list;
  };

  const matchesCondition = (rowVal: unknown, cond: any): boolean => {
    if (!isPlainObject(cond)) {
      if (rowVal instanceof Date && cond instanceof Date) {
        return rowVal.getTime() === cond.getTime();
      }
      return rowVal === cond;
    }

    // Prisma filter operators
    const ops = ['equals', 'not', 'in', 'notIn', 'lt', 'lte', 'gt', 'gte', 'contains', 'startsWith', 'endsWith', 'mode'];
    const keys = Object.keys(cond);
    if (!keys.some((k) => ops.includes(k))) {
      // Exact JSON equality fallback
      return JSON.stringify(rowVal) === JSON.stringify(cond);
    }

    const caseInsensitive = cond.mode === 'insensitive';

    if ('equals' in cond) {
      if (cond.equals === null) return rowVal === null || rowVal === undefined;
      if (caseInsensitive && typeof rowVal === 'string' && typeof cond.equals === 'string') {
        if (rowVal.toLowerCase() !== cond.equals.toLowerCase()) return false;
      } else if (rowVal instanceof Date || cond.equals instanceof Date) {
        if (toTimestamp(rowVal) !== toTimestamp(cond.equals)) return false;
      } else if (rowVal !== cond.equals) {
        return false;
      }
    }
    if ('not' in cond) {
      if (cond.not === null) {
        if (rowVal === null || rowVal === undefined) return false;
      } else if (isPlainObject(cond.not)) {
        if (matchesCondition(rowVal, cond.not)) return false;
      } else if (rowVal === cond.not) {
        return false;
      }
    }
    if ('in' in cond && Array.isArray(cond.in)) {
      if (!cond.in.includes(rowVal)) return false;
    }
    if ('notIn' in cond && Array.isArray(cond.notIn)) {
      if (cond.notIn.includes(rowVal)) return false;
    }
    if ('lt' in cond) {
      if (rowVal == null) return false;
      if (compareValues(rowVal, cond.lt) >= 0) return false;
    }
    if ('lte' in cond) {
      if (rowVal == null) return false;
      if (compareValues(rowVal, cond.lte) > 0) return false;
    }
    if ('gt' in cond) {
      if (rowVal == null) return false;
      if (compareValues(rowVal, cond.gt) <= 0) return false;
    }
    if ('gte' in cond) {
      if (rowVal == null) return false;
      if (compareValues(rowVal, cond.gte) < 0) return false;
    }
    if ('contains' in cond) {
      if (typeof rowVal !== 'string') return false;
      const needle = String(cond.contains);
      const hay = caseInsensitive ? rowVal.toLowerCase() : rowVal;
      const q = caseInsensitive ? needle.toLowerCase() : needle;
      if (!hay.includes(q)) return false;
    }
    if ('startsWith' in cond) {
      if (typeof rowVal !== 'string') return false;
      const needle = String(cond.startsWith);
      const ok = caseInsensitive
        ? rowVal.toLowerCase().startsWith(needle.toLowerCase())
        : rowVal.startsWith(needle);
      if (!ok) return false;
    }
    if ('endsWith' in cond) {
      if (typeof rowVal !== 'string') return false;
      const needle = String(cond.endsWith);
      const ok = caseInsensitive
        ? rowVal.toLowerCase().endsWith(needle.toLowerCase())
        : rowVal.endsWith(needle);
      if (!ok) return false;
    }
    return true;
  };

  const matchesWhere = (model: string, row: Row, where?: Row): boolean => {
    if (!where) return true;
    const modelRels = RELATIONS[model] || {};
    for (const [key, val] of Object.entries(where)) {
      if (val === undefined) continue;
      if (key === 'AND') {
        const list = Array.isArray(val) ? val : [val];
        if (!list.every((w) => matchesWhere(model, row, w))) return false;
        continue;
      }
      if (key === 'OR') {
        const list = Array.isArray(val) ? val : [val];
        if (!list.some((w) => matchesWhere(model, row, w))) return false;
        continue;
      }
      if (key === 'NOT') {
        const list = Array.isArray(val) ? val : [val];
        if (list.some((w) => matchesWhere(model, row, w))) return false;
        continue;
      }
      // Composite unique key (e.g. userId_jobId: { userId, jobId })
      if (!(key in row) && key.includes('_') && isPlainObject(val)) {
        if (!matchesWhere(model, row, val)) return false;
        continue;
      }
      // Relation filter (e.g. order: { companyId }, assignees: { some: { ... } })
      const rel = modelRels[key];
      if (rel && isPlainObject(val)) {
        if (rel.type === 'one') {
          const pk = rel.pk ?? 'id';
          const targetRow = getRows(rel.target).find((r) => r[pk] === row[rel.fk]);
          if (val === null) {
            if (targetRow) return false;
          } else if (!targetRow || !matchesWhere(rel.target, targetRow, val)) {
            return false;
          }
          continue;
        }
        if (rel.type === 'many') {
          const targetRows = getRows(rel.target).filter((r) => r[rel.fk] === row.id);
          if ('some' in val && !targetRows.some((r) => matchesWhere(rel.target, r, val.some))) return false;
          if ('every' in val && !targetRows.every((r) => matchesWhere(rel.target, r, val.every))) return false;
          if ('none' in val && targetRows.some((r) => matchesWhere(rel.target, r, val.none))) return false;
          continue;
        }
      }
      if (!matchesCondition(row[key], val)) return false;
    }
    return true;
  };

  const applyOrderBy = (rows: Row[], orderBy?: any): Row[] => {
    if (!orderBy) return rows;
    const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
    return [...rows].sort((a, b) => {
      for (const spec of specs) {
        for (const [field, dir] of Object.entries(spec)) {
          if (isPlainObject(dir)) continue;
          const cmp = compareValues(a[field], b[field]);
          if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
        }
      }
      return 0;
    });
  };

  const projectRow = (model: string, row: Row, args?: { select?: Row; include?: Row }): Row => {
    const modelRels = RELATIONS[model] || {};
    const out: Row = args?.select ? {} : { ...row };

    const resolveRel = (relName: string, relSpec: any) => {
      if (relName === '_count' && isPlainObject(relSpec?.select)) {
        const counts: Row = {};
        for (const [countKey, countOpt] of Object.entries(relSpec.select)) {
          const r = modelRels[countKey];
          if (r && r.type === 'many') {
            const subWhere = isPlainObject(countOpt) ? countOpt.where : undefined;
            counts[countKey] = getRows(r.target).filter(
              (tr) => tr[r.fk] === row.id && (!subWhere || matchesWhere(r.target, tr, subWhere))
            ).length;
          } else {
            counts[countKey] = 0;
          }
        }
        return counts;
      }
      const rel = modelRels[relName];
      if (!rel) return undefined;
      const subArgs = isPlainObject(relSpec) ? relSpec : undefined;
      if (rel.type === 'one') {
        const fkVal = row[rel.fk];
        if (fkVal == null) return null;
        const pk = rel.pk ?? 'id';
        const target = getRows(rel.target).find((r) => r[pk] === fkVal);
        if (!target) return null;
        return projectRow(rel.target, target, subArgs);
      }
      let targets = getRows(rel.target).filter((r) => r[rel.fk] === row.id);
      if (subArgs?.where) targets = targets.filter((r) => matchesWhere(rel.target, r, subArgs.where));
      if (subArgs?.orderBy) targets = applyOrderBy(targets, subArgs.orderBy);
      if (typeof subArgs?.skip === 'number') targets = targets.slice(subArgs.skip);
      if (typeof subArgs?.take === 'number') targets = targets.slice(0, subArgs.take);
      return targets.map((t) => projectRow(rel.target, t, subArgs));
    };

    if (args?.select) {
      for (const [k, spec] of Object.entries(args.select)) {
        if (!spec) continue;
        if (k === '_count' || modelRels[k]) {
          out[k] = resolveRel(k, spec);
        } else {
          out[k] = row[k] ?? null;
        }
      }
      return out;
    }

    if (args?.include) {
      for (const [k, spec] of Object.entries(args.include)) {
        if (!spec) continue;
        out[k] = resolveRel(k, spec);
      }
    }

    return out;
  };

  const applyCreateData = (model: string, rawData: Row): Row => {
    const defaults = MODEL_DEFAULTS[model]?.() ?? {};
    const now = new Date();
    const row: Row = {
      id: rawData.id || randomUUID(),
      createdAt: rawData.createdAt || now,
      updatedAt: rawData.updatedAt || now,
      ...defaults,
    };

    const modelRels = RELATIONS[model] || {};
    const pendingChildren: Array<{ rel: RelationDef; items: Row[] }> = [];

    for (const [key, val] of Object.entries(rawData)) {
      if (val === undefined) continue;
      const rel = modelRels[key];
      if (rel && isPlainObject(val)) {
        if (rel.type === 'one' && val.connect?.id) {
          row[rel.fk] = val.connect.id;
        } else if (rel.type === 'many') {
          if (Array.isArray(val.create)) {
            pendingChildren.push({ rel, items: val.create });
          } else if (isPlainObject(val.create)) {
            pendingChildren.push({ rel, items: [val.create] });
          } else if (Array.isArray(val.createMany?.data)) {
            pendingChildren.push({ rel, items: val.createMany.data });
          }
        }
        continue;
      }
      row[key] = val;
    }

    getRows(model).push(row);

    for (const { rel, items } of pendingChildren) {
      for (const item of items) {
        applyCreateData(rel.target, { ...item, [rel.fk]: row.id });
      }
    }

    return row;
  };

  const applyUpdateData = (model: string, row: Row, rawData: Row): Row => {
    const modelRels = RELATIONS[model] || {};
    for (const [key, val] of Object.entries(rawData)) {
      if (val === undefined) continue;
      const rel = modelRels[key];
      if (rel && isPlainObject(val)) {
        if (rel.type === 'one') {
          if (val.connect?.id) row[rel.fk] = val.connect.id;
          if (val.disconnect) row[rel.fk] = null;
        } else if (rel.type === 'many') {
          if (val.deleteMany !== undefined) {
            const list = getRows(rel.target);
            for (let i = list.length - 1; i >= 0; i--) {
              if (list[i][rel.fk] === row.id) list.splice(i, 1);
            }
          }
          const toCreate = Array.isArray(val.create)
            ? val.create
            : isPlainObject(val.create)
              ? [val.create]
              : Array.isArray(val.createMany?.data)
                ? val.createMany.data
                : [];
          for (const item of toCreate) {
            applyCreateData(rel.target, { ...item, [rel.fk]: row.id });
          }
        }
        continue;
      }
      if (isPlainObject(val) && ('increment' in val || 'decrement' in val)) {
        const cur = Number(row[key] ?? 0);
        if ('increment' in val) row[key] = cur + Number(val.increment);
        if ('decrement' in val) row[key] = cur - Number(val.decrement);
        continue;
      }
      row[key] = val;
    }
    if ('updatedAt' in row) row.updatedAt = new Date();
    return row;
  };

  const buildDelegate = (rawModel: string) => {
    const model = normalizeModelName(rawModel);
    return {
      async findMany(args: Row = {}) {
        let rows = getRows(model).filter((r) => matchesWhere(model, r, args.where));
        if (args.distinct && Array.isArray(args.distinct)) {
          const seen = new Set<string>();
          rows = rows.filter((r) => {
            const k = args.distinct.map((f: string) => String(r[f])).join('|');
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        }
        rows = applyOrderBy(rows, args.orderBy);
        if (typeof args.skip === 'number') rows = rows.slice(args.skip);
        if (typeof args.take === 'number') rows = rows.slice(0, args.take);
        return rows.map((r) => projectRow(model, r, args));
      },

      async findFirst(args: Row = {}) {
        let rows = getRows(model).filter((r) => matchesWhere(model, r, args.where));
        rows = applyOrderBy(rows, args.orderBy);
        if (typeof args.skip === 'number') rows = rows.slice(args.skip);
        const match = rows[0];
        return match ? projectRow(model, match, args) : null;
      },

      async findUnique(args: Row = {}) {
        const match = getRows(model).find((r) => matchesWhere(model, r, args.where));
        return match ? projectRow(model, match, args) : null;
      },

      async findUniqueOrThrow(args: Row = {}) {
        const match = await this.findUnique(args);
        if (!match) throw Object.assign(new Error(`${model} not found`), { code: 'P2025' });
        return match;
      },

      async create(args: Row) {
        const created = applyCreateData(model, args.data || {});
        return projectRow(model, created, args);
      },

      async createMany(args: Row) {
        const items = Array.isArray(args.data) ? args.data : [];
        let count = 0;
        for (const item of items) {
          applyCreateData(model, item);
          count += 1;
        }
        return { count };
      },

      async createManyAndReturn(args: Row) {
        const items = Array.isArray(args.data) ? args.data : [];
        return items.map((item: Row) => projectRow(model, applyCreateData(model, item), args));
      },

      async update(args: Row) {
        const existing = getRows(model).find((r) => matchesWhere(model, r, args.where));
        if (!existing) {
          throw Object.assign(new Error(`Record to update not found in ${model}`), { code: 'P2025' });
        }
        applyUpdateData(model, existing, args.data || {});
        return projectRow(model, existing, args);
      },

      async updateMany(args: Row = {}) {
        const matches = getRows(model).filter((r) => matchesWhere(model, r, args.where));
        for (const row of matches) {
          applyUpdateData(model, row, args.data || {});
        }
        return { count: matches.length };
      },

      async upsert(args: Row) {
        const existing = getRows(model).find((r) => matchesWhere(model, r, args.where));
        if (existing) {
          applyUpdateData(model, existing, args.update || {});
          return projectRow(model, existing, args);
        }
        const created = applyCreateData(model, args.create || {});
        return projectRow(model, created, args);
      },

      async delete(args: Row) {
        const list = getRows(model);
        const idx = list.findIndex((r) => matchesWhere(model, r, args.where));
        if (idx === -1) {
          throw Object.assign(new Error(`Record to delete not found in ${model}`), { code: 'P2025' });
        }
        const [removed] = list.splice(idx, 1);
        return projectRow(model, removed, args);
      },

      async deleteMany(args: Row = {}) {
        const list = getRows(model);
        let count = 0;
        for (let i = list.length - 1; i >= 0; i--) {
          if (matchesWhere(model, list[i], args.where)) {
            list.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },

      async count(args: Row = {}) {
        return getRows(model).filter((r) => matchesWhere(model, r, args.where)).length;
      },

      async aggregate(args: Row = {}) {
        const rows = getRows(model).filter((r) => matchesWhere(model, r, args.where));
        const res: Row = {};
        if (args._count) {
          if (args._count === true) res._count = rows.length;
          else if (isPlainObject(args._count)) {
            res._count = {};
            for (const k of Object.keys(args._count)) {
              res._count[k] = k === '_all' ? rows.length : rows.filter((r) => r[k] != null).length;
            }
          }
        }
        for (const agg of ['_sum', '_avg', '_min', '_max'] as const) {
          if (!isPlainObject(args[agg])) continue;
          res[agg] = {};
          for (const field of Object.keys(args[agg])) {
            const vals = rows.map((r) => r[field]).filter((v) => typeof v === 'number' && Number.isFinite(v));
            if (agg === '_sum') res[agg][field] = vals.reduce((a, b) => a + b, 0);
            else if (agg === '_avg') res[agg][field] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
            else if (agg === '_min') res[agg][field] = vals.length ? Math.min(...vals) : null;
            else if (agg === '_max') res[agg][field] = vals.length ? Math.max(...vals) : null;
          }
        }
        return res;
      },

      async groupBy(args: Row) {
        const rows = getRows(model).filter((r) => matchesWhere(model, r, args.where));
        const by: string[] = Array.isArray(args.by) ? args.by : [args.by];
        const groups = new Map<string, Row[]>();
        for (const row of rows) {
          const key = JSON.stringify(by.map((f) => row[f] ?? null));
          const bucket = groups.get(key) || [];
          bucket.push(row);
          groups.set(key, bucket);
        }
        const out: Row[] = [];
        for (const bucket of groups.values()) {
          const entry: Row = {};
          for (const f of by) entry[f] = bucket[0][f] ?? null;
          if (args._count) {
            if (args._count === true) entry._count = bucket.length;
            else if (isPlainObject(args._count)) {
              entry._count = {};
              for (const k of Object.keys(args._count)) {
                entry._count[k] = k === '_all' ? bucket.length : bucket.filter((r) => r[k] != null).length;
              }
            }
          }
          for (const agg of ['_sum', '_avg', '_min', '_max'] as const) {
            if (!isPlainObject(args[agg])) continue;
            entry[agg] = {};
            for (const field of Object.keys(args[agg])) {
              const vals = bucket.map((r) => r[field]).filter((v) => typeof v === 'number' && Number.isFinite(v));
              if (agg === '_sum') entry[agg][field] = vals.reduce((a, b) => a + b, 0);
              else if (agg === '_avg') entry[agg][field] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
              else if (agg === '_min') entry[agg][field] = vals.length ? Math.min(...vals) : null;
              else if (agg === '_max') entry[agg][field] = vals.length ? Math.max(...vals) : null;
            }
          }
          out.push(entry);
        }
        return out;
      },
    };
  };

  const delegates = new Map<string, ReturnType<typeof buildDelegate>>();

  const client: any = new Proxy(
    {
      $connect: async () => undefined,
      $disconnect: async () => undefined,
      $queryRaw: async () => [],
      $executeRaw: async () => 0,
      $transaction: async (input: any) => {
        if (typeof input === 'function') {
          return input(client);
        }
        if (Array.isArray(input)) {
          return Promise.all(input);
        }
        return [];
      },
    },
    {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        if (typeof prop !== 'string' || prop.startsWith('$') || prop === 'then') return undefined;
        let d = delegates.get(prop);
        if (!d) {
          d = buildDelegate(prop);
          delegates.set(prop, d);
        }
        return d;
      },
    }
  );

  return client;
}
