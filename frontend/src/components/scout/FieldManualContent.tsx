import React from 'react';
import { Link } from 'react-router-dom';

export const SPATIAL_APK_URL =
  'https://github.com/marcusdax/fieldwright-spatial-instrument/releases/download/v1.0.0-android/fieldwright-spatial-instrument-v1.0.0.apk';
export const NATIVE_APK_URL =
  'https://github.com/marcusdax/fieldwright/releases/download/v1.3.0-android/fieldwright-debug.apk';

const STEPS = [
  {
    num: '01',
    title: 'Select Your Mission Edition & Dispatch Parcel',
    desk: 'Ground Desk (Plate 01)',
    body: 'Choose one of four deep-linkable field profiles directly at the top of AUCTUM · SCOUT: Storm Scout (Tier 1 ladder hail sweep), Spatial Surveyor (Tier 2 3D takeoff), Carrier Adjuster (8-gate carrier packet), or Commercial / TPO (low-slope membrane & parapet plumb). Tap any parcel pin on the interactive plat map or accept an open field dispatch offer.',
    tips: [
      'Share an exact edition directly with any field crew using Share Edition Link (?mode=scout|survey|adjuster|commercial).',
      'Use Street View 360° and 3D Satellite links on Plate 01 to inspect ladder access and pitch before climbing.',
    ],
  },
  {
    num: '02',
    title: 'Record Homeowner Consent & Walk the Perimeter',
    desk: 'Survey Desk (Plate 02)',
    body: 'Consent is the immutable genesis record of every AUCTUM custody chain. Tap Record Homeowner / Site Consent first — faces and license plates are excluded by policy. Next, tap Walk Parcel (or Record Keyframe) around all four corners so RoofStructNet constructs the facet plane graph and isolates roof edges.',
    tips: [
      'Keep your stride on 1/2 (NNAPI or DSP delegate) in hot weather to hold 30 fps without thermal throttling.',
      'Watch the cross-view Normal Consistency (≥ 0.85) and Frame Sharpness (≥ 0.75) gates climb to PASS.',
    ],
  },
  {
    num: '03',
    title: 'Capture Orthogonal 4-Slope Photos & 10×10 Hail Counts',
    desk: 'Ladder Capture Grid',
    body: 'On each orthogonal slope (North 0°, South 180°, East 90°, West 270°), chalk a 10×10 ft test square, increment the bruise counter, and tap Camera (rear lens) or Sample. Every photo is hashed with SHA-256 on-device immediately upon capture and bound into the packet.',
    tips: [
      'Even without cellular signal on a metal or rural roof, toggle OFFLINE QUEUE — all captures save locally and sync automatically once signal returns.',
      'Field scouts lock a guaranteed $15.00 floor escrow per uploaded mission (Role Ends at Upload).',
    ],
  },
  {
    num: '04',
    title: 'Resolve Topology, Confirm Material Stamp & Lock Scale',
    desk: 'Calibration & Vision Heads',
    body: 'Switch between the 6 Spatial Vision Heads (Planes, Edges, Footprint, Prompt, Stamp, Splats) to verify geometry. If a complex hip roof throws a false valley warning, tap Run ST-CoMerge. Confirm the PaddleOCR manufacturer shingle/membrane stamp, enter or accept the eave height reference (ft) to convert monocular squares to calibrated squares, and lock GNSS site coordinates.',
    tips: [
      'In SAM 2 Prompt mode, tap directly on any roof plane or membrane lap to drop refinement prompt circles.',
      'For commercial parapets, use the Structure & Parapet Plumb Sight slider or arm your phone gyroscope.',
    ],
  },
  {
    num: '05',
    title: 'Seal the SHA-256 Merkle Packet & Verify Custody',
    desk: 'Vault Desk (Plate 03)',
    body: 'Once all verification gates read PASS, tap Seal Verified AUCTUM Packet. AUCTUM · SCOUT hashes a six-record append-only custody chain (CONSENT → CAPTURE → ATTEST → CORRECTION → CUSTODY → SEAL) and computes an RFC-style Merkle root verified both client-side and server-side.',
    tips: [
      'Tap Verify SHA-256 Chain to run live cryptographic validation against both your device and the Atlas API.',
      'Tap Export Carrier JSON to download a structured Xactimate-ready packet for insurance desk review.',
    ],
  },
  {
    num: '06',
    title: 'File Live to the Atlas Estimate Desk & Mint Trust Passport',
    desk: 'Atlas Desk (Plate 04)',
    body: 'Review calibrated squares, waste factor, bundle count, ridge/hip/eave linear feet, and transparent economics (projected subtotal + disclosed 2.5% Auctum platform fee). Tap File Live to Atlas Estimate Desk to mint a live Atlas Job & Estimate, Public Job Passport (/p/:slug), and Homeowner Wet-Ink Approval + Texas Property Code §53.284 Statutory Lien Waiver link.',
    tips: [
      'Every filed job publishes an independent public trust passport anyone (homeowner, carrier, or lender) can verify without a login.',
      'Open the Homeowner E-Sign link right on-site to capture a wet-ink signature and lock the job.',
    ],
  },
];

const VISION_HEADS = [
  { code: '01', name: 'RoofStructNet (Planes)', role: 'Builds 3D facet plane graph & triggers ST-CoMerge false-valley elimination on complex hip roofs.' },
  { code: '02', name: 'YOLOv8-OBB (Edges)', role: 'Edge-first oriented bounding boxes — locks eaves, rakes, ridges, and hips before trusting corners.' },
  { code: '03', name: 'OBMv2 (Footprint)', role: 'Separates off-nadir roof eave overhang from interior structural wall footprint (dashed amber ring).' },
  { code: '04', name: 'SAM 2 (Prompt)', role: 'Interactive tap-to-mask refinement over hail bruise clusters, lifted flashing, or TPO open laps.' },
  { code: '05', name: 'PaddleOCR (Stamp)', role: 'Reads manufacturer shingle wrapper or membrane heat-weld stamps (e.g. GAF Timberline HDZ, Carlisle 60-mil).' },
  { code: '06', name: 'LiDAR-Assist 3DGS (Splats)', role: 'Projects 2D deterioration & moisture masks into 3D Gaussian splat fields for spatial review.' },
];

export function FieldManualContent({ embedded = false }: { embedded?: boolean }) {
  return (
    <div className={embedded ? 'space-y-6' : 'space-y-8'}>
      {/* Cover / Masthead Plate */}
      <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[hsl(var(--border))] pb-5">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C2F22] dark:text-[#d9b464]">
              AUCTUM · ATLAS FIELD PUBLICATION · EDITION 2.6 · ILLUSTRATED SOP
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[hsl(var(--text-primary))] sm:text-4xl">
              AUCTUM · SCOUT Illustrated Walk-Through Field Manual
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[hsl(var(--text-secondary))]">
              Step-by-step operational guide from storm dispatch and 4-slope ladder capture to 6-head spatial roof
              surveying, SHA-256 Merkle custody sealing, and live Atlas Estimate &amp; Public Trust Passport filing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
            >
              Print / Save PDF
            </button>
            {!embedded && (
              <Link
                to="/scout"
                className="inline-flex min-h-[40px] items-center rounded-sm bg-[#8C2F22] px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
              >
                Launch AUCTUM · SCOUT &rarr;
              </Link>
            )}
          </div>
        </div>

        {/* Quick Specs Band */}
        <div className="mt-5 grid grid-cols-2 gap-px border border-[hsl(var(--border))] bg-[hsl(var(--border))] sm:grid-cols-4">
          {[
            ['MISSION EDITIONS', '4 Deep-Linkable Modes'],
            ['VISION STACK', '6 Spatial Heads + ST-CoMerge'],
            ['CUSTODY PROOF', '6-Record RFC SHA-256 Merkle'],
            ['ECONOMICS', '$15 Floor · 2.5% Disclosed Fee'],
          ].map(([k, v]) => (
            <div key={k} className="bg-[hsl(var(--background-elevated))] px-3.5 py-2.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--text-tertiary))]">{k}</p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-[hsl(var(--text-primary))]">{v}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Plate I: Bespoke 4-Slope Field Inspection Diagram */}
      <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C2F22] dark:text-[#d9b464]">
          FIGURE 01 · ORTHOGONAL 4-SLOPE LADDER CAPTURE &amp; EAVE SCALE CALIBRATION
        </p>
        <div className="mt-3 overflow-hidden rounded-sm border border-[hsl(var(--border))] bg-[#F1F2EA]">
          <img
            src="/brand/manual_4slope_diagram.jpg"
            alt="Isometric residential hip roof showing North, South, East, West ladder viewpoints, 10x10 hail test square, eave height calibration bar, and GNSS reticle"
            className="w-full object-cover"
          />
        </div>
        <p className="mt-2.5 text-xs leading-relaxed text-[hsl(var(--text-secondary))]">
          <strong className="text-[hsl(var(--text-primary))]">Field Standard:</strong> Photograph all four orthogonal roof slopes (0° N, 180° S,
          90° E, 270° W) with a chalked 10×10 ft hail test square on the windward slope, record the eave vertical
          reference height (ft) to anchor monocular roof scale, and lock GNSS coordinates before descending.
        </p>
      </section>

      {/* 6-Step Illustrated Operational Walk-Through */}
      <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C2F22] dark:text-[#d9b464]">
          OPERATIONAL WALK-THROUGH · CONSENT TO VERIFIED SEAL
        </p>
        <h3 className="mt-1 font-display text-2xl font-semibold text-[hsl(var(--text-primary))]">Six-Step Field Sequence</h3>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {STEPS.map((step) => (
            <article key={step.num} className="flex flex-col rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-4">
              <div className="flex items-center justify-between gap-2 border-b border-[hsl(var(--border))] pb-2.5">
                <span className="font-mono text-xs font-bold text-[#8C2F22] dark:text-[#d9b464]">STEP {step.num}</span>
                <span className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[hsl(var(--text-secondary))]">
                  {step.desk}
                </span>
              </div>
              <h4 className="mt-3 font-display text-lg font-semibold text-[hsl(var(--text-primary))]">{step.title}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[hsl(var(--text-secondary))]">{step.body}</p>
              <ul className="mt-3 space-y-1.5 border-t border-[hsl(var(--border))] pt-2.5 text-[11px] text-[hsl(var(--text-primary))]">
                {step.tips.map((tip) => (
                  <li key={tip} className="flex gap-2">
                    <span className="font-mono font-bold text-[hsl(var(--emerald))]">✓</span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* Plate II: Bespoke 6-Head Spatial Perception Stack + Table */}
      <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C2F22] dark:text-[#d9b464]">
          FIGURE 02 · SIX-HEAD SPATIAL PERCEPTION &amp; ST-COMERGE TOPOLOGY STACK
        </p>
        <div className="mt-3 overflow-hidden rounded-sm border border-[hsl(var(--border))] bg-[#F1F2EA]">
          <img
            src="/brand/manual_spatial_heads.jpg"
            alt="Exploded isometric roof blueprint illustrating the 6 spatial vision heads from wall footprint through facet planes, edge strokes, and defect masks"
            className="w-full object-cover"
          />
        </div>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {VISION_HEADS.map((vh) => (
            <div key={vh.code} className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8C2F22] dark:text-[#d9b464]">
                HEAD {vh.code} · {vh.name}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[hsl(var(--text-secondary))]">{vh.role}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Plate III: Live Interface Reference Screenshots */}
      <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C2F22] dark:text-[#d9b464]">
          FIGURE 03 &amp; 04 · LIVE INTERFACE REFERENCE (DAYLIGHT LINEN &amp; DARK BOOKCLOTH)
        </p>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <figure className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
            <img
              src="/brand/manual_scout_survey_ui.png"
              alt="AUCTUM Scout Spatial Surveyor view showing isometric RoofStructNet model, 8/8 gates passing, and Oxblood Seal Verified AUCTUM Packet button"
              className="w-full rounded-sm border border-[hsl(var(--border))] object-cover"
            />
            <figcaption className="mt-2 font-mono text-[11px] text-[hsl(var(--text-secondary))]">
              <strong className="text-[hsl(var(--text-primary))]">FIG 03 · Survey Desk:</strong> 4-Edition selector, live 3D isometric roof
              stage, PaddleOCR stamp badge, 8/8 seal gates, and primary Oxblood Seal CTA.
            </figcaption>
          </figure>
          <figure className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] p-3">
            <img
              src="/brand/manual_scout_vault_ui.png"
              alt="AUCTUM Scout Cryptographic Vault view in dark rough bookcloth mode showing 6-record SHA-256 Merkle chain and live filed Estimate and Trust Passport buttons"
              className="w-full rounded-sm border border-[hsl(var(--border))] object-cover"
            />
            <figcaption className="mt-2 font-mono text-[11px] text-[hsl(var(--text-secondary))]">
              <strong className="text-[hsl(var(--text-primary))]">FIG 04 · Cryptographic Vault:</strong> 6-record canonical SHA-256 chain,
              client + server Merkle verification, Carrier JSON export, and live Estimate / Trust Passport / Lien Waiver links.
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Android APK Sideload & Installation Quick Card */}
      <section className="rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C2F22] dark:text-[#d9b464]">
          APPENDIX · ANDROID FIELD HARDWARE INSTALLATION (APK)
        </p>
        <h3 className="mt-1 font-display text-xl font-semibold text-[hsl(var(--text-primary))]">Installing the Android Field APKs</h3>
        <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-[hsl(var(--text-secondary))]">
          Choose either the lightweight <strong className="text-[hsl(var(--text-primary))]">Fieldwright Spatial Instrument APK (3.7 MB)</strong>{' '}
          for the 6-head spatial roof survey &amp; SHA-256 Merkle vault, or the{' '}
          <strong className="text-[hsl(var(--text-primary))]">Fieldwright Native Android APK (21.4 MB)</strong> for native CameraX EXIF WGS-84
          geo-stamping &amp; freehand annotation studio. On Android, tap either link below, allow installs from
          your browser if prompted, and grant Location &amp; Camera permissions on first launch.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={SPATIAL_APK_URL}
            download="fieldwright-spatial-instrument-v1.0.0.apk"
            className="inline-flex min-h-[44px] items-center rounded-sm bg-[#8C2F22] px-4 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#F1F2EA] hover:bg-[#73251B]"
          >
            Download Spatial Instrument APK (3.7 MB) &darr;
          </a>
          <a
            href={NATIVE_APK_URL}
            download="fieldwright-native-v1.3.0.apk"
            className="inline-flex min-h-[44px] items-center rounded-sm border border-[hsl(var(--border))] bg-[hsl(var(--background-elevated))] px-4 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))]"
          >
            Download Native Fieldwright APK (21.4 MB) &darr;
          </a>
        </div>
      </section>
    </div>
  );
}
