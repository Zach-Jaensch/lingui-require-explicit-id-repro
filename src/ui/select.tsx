// A plain UI dropdown component that merely happens to be named `Select`.
// This is a self-contained local component — it has NOTHING to do with Lingui
// and is not imported from any `@lingui/*/macro` package.
export function Select(props: { children: React.ReactNode }) {
  return <div role="listbox">{props.children}</div>;
}

export function SelectItem(props: { value: string; children: React.ReactNode }) {
  return <div role="option">{props.children}</div>;
}
