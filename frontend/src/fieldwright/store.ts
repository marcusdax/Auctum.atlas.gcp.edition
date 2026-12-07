import { create } from 'zustand';
import { appendRecord, merkleRoot, type EvidenceRecord } from './chain';
import {
  emptyWalk,
  jobById,
  JOBS,
  takeoff,
  type DelegateId,
  type Fix,
  type HeadId,
  type ViewId,
  type Walk,
} from './model';
import { saveFieldNoteToFirestore } from '../lib/firebase';

export type Packet = {
  id: string;
  jobId: string;
  code: string;
  address: string;
  sealedAt: string;
  merkle: string;
  records: EvidenceRecord[];
  tier: string;
  squares: number;
  areaSqFt: number;
  pitch: string;
  material: string;
  bundles: number | null;
  atlasFiled: boolean;
  firestoreSynced?: boolean;
  head: HeadId;
  delegate: DelegateId;
  stride: 1 | 2 | 4;
  label: string;
};

type Persisted = {
  online: boolean;
  view: ViewId;
  activeJobId: string;
  consented: string[];
  walks: Record<string, Walk>;
  fixes: Record<string, Fix>;
  packets: Packet[];
  head: HeadId;
  delegate: DelegateId;
  stride: 1 | 2 | 4;
  plan: boolean;
  selectedPlane: string | null;
};

const KEY = 'fieldwright-spatial-v1';

function seedWalks(): Record<string, Walk> {
  return Object.fromEntries(JOBS.map((job) => [job.id, emptyWalk()]));
}

function seedFixes(): Record<string, Fix> {
  return Object.fromEntries(JOBS.map((job) => [job.id, { mode: 'none' as const }]));
}

const initial: Persisted = {
  online: true,
  view: 'ground',
  activeJobId: JOBS[0]!.id,
  consented: [],
  walks: seedWalks(),
  fixes: seedFixes(),
  packets: [],
  head: 'structnet',
  delegate: 'nnapi',
  stride: 2,
  plan: false,
  selectedPlane: 'n',
};

type FieldState = Persisted & {
  hydrated: boolean;
  sealing: boolean;
  sealError: string;
  verifyNote: string;
  hydrate: () => void;
  setView: (view: ViewId) => void;
  setJob: (id: string) => void;
  setOnline: (online: boolean) => void;
  grantConsent: () => void;
  addFrame: () => void;
  mergeTopology: () => void;
  confirmLabel: () => void;
  acceptScale: (feet: number) => void;
  setPlumb: (deg: number) => void;
  addSam: (planeId: string, u: number, v: number) => void;
  setHead: (head: HeadId) => void;
  setDelegate: (delegate: DelegateId) => void;
  setStride: (stride: 1 | 2 | 4) => void;
  setPlan: (plan: boolean) => void;
  setSelected: (id: string) => void;
  setFix: (fix: Fix) => void;
  seal: () => Promise<void>;
  fileAtlas: (packetId: string) => void;
  setVerifyNote: (note: string) => void;
  resetBook: () => void;
};

function persist(state: FieldState) {
  if (typeof window === 'undefined') return;
  const data: Persisted = {
    online: state.online,
    view: state.view,
    activeJobId: state.activeJobId,
    consented: state.consented,
    walks: state.walks,
    fixes: state.fixes,
    packets: state.packets,
    head: state.head,
    delegate: state.delegate,
    stride: state.stride,
    plan: state.plan,
    selectedPlane: state.selectedPlane,
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors in restricted frames
  }
}

function walkOf(state: FieldState): Walk {
  return state.walks[state.activeJobId] ?? emptyWalk();
}

export const useFieldwright = create<FieldState>((set, get) => ({
  ...initial,
  hydrated: false,
  sealing: false,
  sealError: '',
  verifyNote: '',

  hydrate: () => {
    if (get().hydrated || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Persisted>;
        set({
          ...initial,
          ...parsed,
          walks: { ...seedWalks(), ...(parsed.walks ?? {}) },
          fixes: { ...seedFixes(), ...(parsed.fixes ?? {}) },
          hydrated: true,
        });
        return;
      }
    } catch {
      // Ignore corrupt local state
    }
    set({ hydrated: true });
  },

  setView: (view) => {
    set({ view });
    persist(get());
  },

  setJob: (id) => {
    const job = jobById(id);
    set({
      activeJobId: job.id,
      selectedPlane: job.planes[0]?.id ?? null,
      view: 'survey',
    });
    persist(get());
  },

  setOnline: (online) => {
    set({ online });
    persist(get());
  },

  grantConsent: () => {
    const id = get().activeJobId;
    if (get().consented.includes(id)) return;
    set({ consented: [...get().consented, id] });
    persist(get());
  },

  addFrame: () => {
    const state = get();
    const job = jobById(state.activeJobId);
    if (!state.consented.includes(job.id)) return;
    const walk = walkOf(state);
    const nextFrames = Math.min(job.frameTarget + 2, walk.frames + 1);
    set({ walks: { ...state.walks, [job.id]: { ...walk, frames: nextFrames } } });
    persist(get());
  },

  mergeTopology: () => {
    const state = get();
    const job = jobById(state.activeJobId);
    const walk = walkOf(state);
    set({ walks: { ...state.walks, [job.id]: { ...walk, merged: true } } });
    persist(get());
  },

  confirmLabel: () => {
    const state = get();
    const job = jobById(state.activeJobId);
    const walk = walkOf(state);
    set({ walks: { ...state.walks, [job.id]: { ...walk, ocrConfirmed: true } } });
    persist(get());
  },

  acceptScale: (feetVal) => {
    const state = get();
    const job = jobById(state.activeJobId);
    const walk = walkOf(state);
    const clean = Math.max(4, Math.min(60, Number.isFinite(feetVal) ? feetVal : job.storyFt));
    set({ walks: { ...state.walks, [job.id]: { ...walk, scaleFt: clean } } });
    persist(get());
  },

  setPlumb: (deg) => {
    const state = get();
    const job = jobById(state.activeJobId);
    const walk = walkOf(state);
    set({ walks: { ...state.walks, [job.id]: { ...walk, plumb: deg } } });
    persist(get());
  },

  addSam: (planeId, u, v) => {
    const state = get();
    const job = jobById(state.activeJobId);
    const walk = walkOf(state);
    const sam = [...walk.sam, { planeId, u, v }].slice(-8);
    set({ walks: { ...state.walks, [job.id]: { ...walk, sam } }, selectedPlane: planeId });
    persist(get());
  },

  setHead: (head) => {
    set({ head });
    persist(get());
  },

  setDelegate: (delegate) => {
    set({ delegate });
    persist(get());
  },

  setStride: (stride) => {
    set({ stride });
    persist(get());
  },

  setPlan: (plan) => {
    set({ plan });
    persist(get());
  },

  setSelected: (id) => set({ selectedPlane: id }),

  setFix: (fix) => {
    const id = get().activeJobId;
    set({ fixes: { ...get().fixes, [id]: fix } });
    persist(get());
  },

  seal: async () => {
    const state = get();
    const job = jobById(state.activeJobId);
    if (state.packets.some((p) => p.jobId === job.id)) return;
    set({ sealing: true, sealError: '' });
    try {
      const walk = walkOf(state);
      const fix = state.fixes[job.id] ?? { mode: 'none' as const };
      const sheet = takeoff(job, walk);
      const at = new Date().toISOString();
      const records: EvidenceRecord[] = [];
      let cursor: EvidenceRecord | null = null;
      cursor = await appendRecord(
        cursor,
        'CONSENT',
        {
          job: job.code,
          scope: 'roof geometry, surface condition, material label',
          faces: false,
        },
        at,
      );
      records.push(cursor);
      cursor = await appendRecord(
        cursor,
        'CAPTURE',
        {
          frames: walk.frames,
          head: state.head,
          delegate: state.delegate,
          stride: state.stride,
          plan: state.plan,
        },
        at,
      );
      records.push(cursor);
      cursor = await appendRecord(
        cursor,
        'ATTEST',
        {
          pitch: job.pitchLabel,
          squares: Number(sheet.squares.toFixed(2)),
          area: Math.round(sheet.areaSqFt),
          scaleFt: walk.scaleFt ?? 0,
          site: fix.mode,
          plumbDeg: Number(walk.plumb.toFixed(2)),
        },
        at,
      );
      records.push(cursor);
      if (walk.ocrConfirmed) {
        cursor = await appendRecord(cursor, 'CORRECTION', { from: job.misread, to: job.truthLabel }, at);
        records.push(cursor);
      }
      cursor = await appendRecord(
        cursor,
        'CUSTODY',
        { holder: 'on-device sample book + AUCTUM Atlas', transmitted: false },
        at,
      );
      records.push(cursor);
      const root = await merkleRoot(records.map((r) => r.hash));
      cursor = await appendRecord(
        cursor,
        'SEAL',
        { tier: 'Verified by AUCTUM', merkle: root.slice(0, 16), demo: true },
        at,
      );
      records.push(cursor);
      const merkle = await merkleRoot(records.map((r) => r.hash));
      const packetId = `pkt_${job.id.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}`;

      let firestoreSynced = false;
      try {
        const fsId = await saveFieldNoteToFirestore({
          id: packetId,
          address: `${job.address}, ${job.place}`,
          lat: fix.lat ?? job.lat,
          lng: fix.lon ?? job.lon,
          severity: job.needsMerge ? 'severe' : 'moderate',
          summary: `${job.code} · ${job.roofClass} · ${sheet.squares.toFixed(2)} sq (${job.pitchLabel}) · ${job.truthLabel} · Merkle ${merkle.slice(0, 24)}`,
        });
        firestoreSynced = Boolean(fsId);
      } catch {
        // Offline or unauthenticated Firebase session — local sealed chain remains intact
      }

      const packet: Packet = {
        id: packetId,
        jobId: job.id,
        code: job.code,
        address: job.address,
        sealedAt: at,
        merkle,
        records,
        tier: 'Verified by AUCTUM',
        squares: sheet.squares,
        areaSqFt: sheet.areaSqFt,
        pitch: job.pitchLabel,
        material: job.material,
        bundles: sheet.bundles,
        atlasFiled: false,
        firestoreSynced,
        head: state.head,
        delegate: state.delegate,
        stride: state.stride,
        label: job.truthLabel,
      };
      set({ packets: [packet, ...get().packets], sealing: false, view: 'vault' });
      persist(get());
    } catch (error) {
      set({
        sealing: false,
        sealError: error instanceof Error ? error.message : 'Seal failed.',
      });
    }
  },

  fileAtlas: (packetId) => {
    set({
      packets: get().packets.map((p) => (p.id === packetId ? { ...p, atlasFiled: true } : p)),
    });
    persist(get());
  },

  setVerifyNote: (note) => set({ verifyNote: note }),

  resetBook: () => {
    if (typeof window !== 'undefined') window.localStorage.removeItem(KEY);
    set({ ...initial, hydrated: true, sealing: false, sealError: '', verifyNote: '' });
  },
}));
