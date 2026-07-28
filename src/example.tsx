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
