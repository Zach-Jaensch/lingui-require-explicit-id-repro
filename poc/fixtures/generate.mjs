import { CANONICAL_NAMES } from "../rules/shared.mjs";

/**
 * Deterministic corpus generator for the benchmark. A fixed seed makes every
 * run identical so timing comparisons between variants are apples-to-apples and
 * reproducible across machines.
 *
 * The mix mirrors a real MFE codebase: most files touch no Lingui at all (the
 * case the import-aware options optimise for via early exit), a meaningful
 * minority use the macros/ICU components the normal way, and a small slice use
 * the alias / namespace forms that separate the variants' accuracy. Each kind
 * exercises the ICU-component path (`<Select>` / `<Plural>`) this repro is
 * about, not just `<Trans>` and `t()`.
 */

/** Approximate share of each file kind for the default realistic mix. Sums to 1. */
export const REALISTIC_MIX = {
  nonLingui: 0.65,
  linguiStandard: 0.25,
  aliased: 0.05,
  namespace: 0.05,
};

/**
 * A mix dominated by non-Lingui files. Used to showcase the early-exit path the
 * plan calls out: on files that import nothing from Lingui, Options 1/2
 * register no visitors and Option 3 finds no references, so their cost
 * approaches zero.
 */
export const NON_LINGUI_HEAVY_MIX = {
  nonLingui: 0.95,
  linguiStandard: 0.03,
  aliased: 0.01,
  namespace: 0.01,
};

/** Mulberry32 — a tiny, fast, seedable PRNG. Determinism over cryptography. */
function createRng(seed) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A file with no Lingui import. Includes an i18n look-alike `t()` and a UI-kit
 * `<Select>` to stress the baseline's false positives — the import-aware
 * variants must skip this file entirely.
 */
function nonLinguiFile(index) {
  return `import { useState } from "react";
import { Select } from "@acme/ui-kit";
import { t } from "@acme/telemetry";

interface Props${index} {
  label: string;
}

export function Widget${index}({ label }: Props${index}) {
  const [open, setOpen] = useState(false);
  t("analytics.event.${index}");

  return (
    <section>
      <button onClick={() => setOpen((v) => !v)}>{label}</button>
      {open ? <Select value={${index}}>decorative</Select> : null}
    </section>
  );
}
`;
}

/**
 * A standard Lingui file: real `<Trans>`, ICU `<Plural>`, and `t()`, some with
 * an explicit id and some without.
 */
function linguiStandardFile(index) {
  return `import { Trans, Plural, useLingui } from "@lingui/react/macro";
import { t } from "@lingui/core/macro";

export function Panel${index}({ count }: { count: number }) {
  const { i18n } = useLingui();
  const missing = t\`Untitled ${index}\`;
  const labeled = t({ id: "panel.${index}", message: "Labeled" });

  return (
    <div title={missing + labeled}>
      <Trans>Body copy ${index} without an id</Trans>
      <Plural value={count} one="# item" other="# items" />
      <Trans id="panel.body.${index}">Body copy with an id</Trans>
    </div>
  );
}
`;
}

/**
 * Aliased imports (`Trans as T`, `Select as I18nSelect`, `t as translate`) —
 * baseline false negatives.
 */
function aliasedFile(index) {
  return `import {
  Trans as T,
  Select as I18nSelect,
  t as translate,
} from "@lingui/react/macro";

export function Aliased${index}({ gender }: { gender: string }) {
  const label = translate\`Aliased ${index}\`;

  return (
    <p aria-label={label}>
      <T>Aliased trans ${index}</T>
      <I18nSelect value={gender} _male="He" other="They" />
    </p>
  );
}
`;
}

/** Namespace import (`import * as macro; macro.t(...)`) — only Option 3 catches. */
function namespaceFile(index) {
  return `import * as macro from "@lingui/core/macro";

export function fromNamespace${index}() {
  return macro.t({ message: "Namespaced ${index}" });
}
`;
}

const GENERATORS = {
  nonLingui: nonLinguiFile,
  linguiStandard: linguiStandardFile,
  aliased: aliasedFile,
  namespace: namespaceFile,
};

/** Expands the mix ratios into a concrete bag of `fileCount` kinds. */
function planKinds(fileCount, mix) {
  const kinds = [];

  for (const [kind, share] of Object.entries(mix)) {
    const count = Math.round(fileCount * share);

    for (let i = 0; i < count; i += 1) {
      kinds.push(kind);
    }
  }

  // Rounding can leave the bag slightly short or long; pad or trim to exact.
  while (kinds.length < fileCount) {
    kinds.push("nonLingui");
  }

  return kinds.slice(0, fileCount);
}

/** Fisher–Yates shuffle driven by the seeded RNG so ordering is stable. */
function shuffle(items, rng) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }

  return items;
}

/**
 * Generates a corpus of `{ filename, code }` files. The distribution is fixed
 * by `mix` (defaults to {@link REALISTIC_MIX}); the seed only controls
 * interleaving so a warm linter sees a realistic, non-clustered file order.
 */
export function generateCorpus({
  fileCount = 400,
  seed = 1,
  mix = REALISTIC_MIX,
} = {}) {
  const rng = createRng(seed);
  const kinds = shuffle(planKinds(fileCount, mix), rng);

  return kinds.map((kind, index) => ({
    kind,
    filename: `corpus/${kind}-${index}.tsx`,
    code: GENERATORS[kind](index),
  }));
}

/** Human-readable breakdown of a corpus by file kind. */
export function summarizeCorpus(corpus) {
  const counts = {};

  for (const file of corpus) {
    counts[file.kind] = (counts[file.kind] ?? 0) + 1;
  }

  return counts;
}

// Re-export so the benchmark can sanity-check names without another import.
export { CANONICAL_NAMES };
