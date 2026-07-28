import { Plural, Select as I18nSelect } from "@lingui/react/macro";
import { Select, SelectItem } from "./ui/select";

// FALSE POSITIVE:
// `<Select>` here is the local UI component imported above — it is not a Lingui
// ICU macro. Yet `lingui/require-explicit-id` reports:
//
//   error  Lingui ICU component requires an explicit 'id' attribute
//          lingui/require-explicit-id
//
// because the rule matches purely on the JSX element name (`Select`, `Plural`,
// `SelectOrdinal`) without checking whether the element is imported from Lingui.
export function ThemePicker() {
  return (
    <Select>
      <SelectItem value="light">Light</SelectItem>
      <SelectItem value="dark">Dark</SelectItem>
    </Select>
  );
}

// CORRECT (control):
// `<Plural>` is the genuine Lingui ICU macro imported under its canonical name.
// It has no `id`, and the rule correctly reports it. This confirms the check is
// keyed on the JSX element name, not on the import.
export function ItemCount({ count }: { count: number }) {
  return <Plural value={count} one="# item" other="# items" />;
}

// FALSE NEGATIVE (mirror image of the same bug):
// `<I18nSelect>` IS the genuine Lingui `Select` ICU macro — imported from
// `@lingui/react/macro` under a local alias. It has no `id`, so the rule should
// report it. But because the rule matches on the JSX element name as written
// (`I18nSelect`) rather than on the imported binding, it is silently ignored.
export function Greeting({ gender }: { gender: string }) {
  return (
    <I18nSelect
      value={gender}
      _male="He replied"
      _female="She replied"
      other="They replied"
    />
  );
}
