/**
 * Correctness fixtures for the import-aware Lingui POC.
 *
 * Each case carries the source under test, the _ground truth_ (`truth`: how
 * many `require-explicit-id` violations the file actually contains), and the
 * count each variant is expected to report (`expect`). Where a variant's
 * expectation differs from `truth`, `defect` explains the false
 * positive/negative — this is the documented behaviour the POC exists to
 * demonstrate.
 *
 * Reading the table top to bottom shows the accuracy hierarchy baseline <
 * option1 < option2 < option3. The ICU-component cases (`<Select>` false
 * positive, aliased `<I18nSelect>` false negative) are the exact bug the root
 * README reproduces.
 */
export const cases = [
  {
    name: "lingui <Select> ICU without id",
    code: `import { Select } from '@lingui/react/macro';
export const A = ({ g }: { g: string }) => (
  <Select value={g} _male="He" other="They" />
);
`,
    truth: 1,
    expect: { baseline: 1, option1: 1, option2: 1, option3: 1 },
  },
  {
    name: "lingui <Plural> ICU without id",
    code: `import { Plural } from '@lingui/react/macro';
export const A = ({ n }: { n: number }) => (
  <Plural value={n} one="# item" other="# items" />
);
`,
    truth: 1,
    expect: { baseline: 1, option1: 1, option2: 1, option3: 1 },
  },
  {
    name: "plain lingui <Trans> without id",
    code: `import { Trans } from '@lingui/react/macro';
export const A = () => <Trans>Hello world</Trans>;
`,
    truth: 1,
    expect: { baseline: 1, option1: 1, option2: 1, option3: 1 },
  },
  {
    name: "plain lingui t() call without id",
    code: `import { t } from '@lingui/core/macro';
export const label = t({ message: 'Save changes' });
`,
    truth: 1,
    expect: { baseline: 1, option1: 1, option2: 1, option3: 1 },
  },
  {
    name: "lingui tagged template t`...`",
    code: `import { t } from '@lingui/core/macro';
export const label = t\`Save changes\`;
`,
    truth: 1,
    expect: { baseline: 1, option1: 1, option2: 1, option3: 1 },
  },
  {
    name: "correct usage: <Select id> and t({ id }) — no violations",
    code: `import { Select } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
export const a = t({ id: 'greeting', message: 'Hi' });
export const B = ({ g }: { g: string }) => (
  <Select id="reply" value={g} _male="He" other="They" />
);
`,
    truth: 0,
    expect: { baseline: 0, option1: 0, option2: 0, option3: 0 },
  },
  {
    name: "non-lingui <Select> from a UI kit",
    code: `import { Select } from './ui/select';
export const A = () => <Select>Pick one</Select>;
`,
    truth: 0,
    expect: { baseline: 1, option1: 0, option2: 0, option3: 0 },
    defect: {
      baseline: "false positive: any `<Select>` matches regardless of origin",
    },
  },
  {
    name: "aliased ICU import: Select as I18nSelect",
    code: `import { Select as I18nSelect } from '@lingui/react/macro';
export const A = ({ g }: { g: string }) => (
  <I18nSelect value={g} _male="He" other="They" />
);
`,
    truth: 1,
    expect: { baseline: 0, option1: 1, option2: 1, option3: 1 },
    defect: {
      baseline: "false negative: alias hides the canonical `Select` name",
    },
  },
  {
    name: "aliased tagged template: t as _t",
    code: `import { t as _t } from '@lingui/core/macro';
export const label = _t\`Save\`;
`,
    truth: 1,
    expect: { baseline: 0, option1: 1, option2: 1, option3: 1 },
    defect: {
      baseline: "false negative: alias hides the canonical `t` name",
    },
  },
  {
    name: "non-lingui look-alike t() (no lingui import)",
    code: `import { t } from '@my-org/i18n';
export const label = t({ message: 'Save' });
`,
    truth: 0,
    expect: { baseline: 1, option1: 0, option2: 0, option3: 0 },
    defect: {
      baseline: "false positive: `t()` matches even with no lingui import",
    },
  },
  {
    name: "local shadowing: real lingui t() + shadowed local t()",
    code: `import { t } from '@lingui/core/macro';
export const real = t({ message: 'Real' });
export function f() {
  const t = (value: { message: string }) => value.message;
  return t({ message: 'Fake' });
}
`,
    truth: 1,
    expect: { baseline: 2, option1: 2, option2: 1, option3: 1 },
    defect: {
      baseline: "false positive: name match can't see the local shadow",
      option1: "false positive: flat name map can't see the local shadow",
    },
  },
  {
    name: "namespace import: macro.t({ message })",
    code: `import * as macro from '@lingui/core/macro';
export const label = macro.t({ message: 'Hi' });
`,
    truth: 1,
    expect: { baseline: 0, option1: 0, option2: 0, option3: 1 },
    defect: {
      baseline: "false negative: member-expression callee has no `.name`",
      option1: "false negative: only bare-identifier callees are matched",
      option2:
        "false negative: namespace access isn't a bare-identifier binding",
    },
  },
];
