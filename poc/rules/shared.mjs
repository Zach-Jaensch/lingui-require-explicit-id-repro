import { findVariable, ReferenceTracker, READ } from "@eslint-community/eslint-utils";

/**
 * ESTree / estree-jsx node type names used across the variants. Declaring them
 * as plain string constants keeps this POC free of a hard dependency on
 * `@typescript-eslint/utils` (which the repro only pulls in transitively via
 * `eslint-plugin-lingui`); the parser still emits these exact `type` strings.
 */
export const AST = Object.freeze({
  CallExpression: "CallExpression",
  Identifier: "Identifier",
  ImportDeclaration: "ImportDeclaration",
  ImportDefaultSpecifier: "ImportDefaultSpecifier",
  ImportNamespaceSpecifier: "ImportNamespaceSpecifier",
  ImportSpecifier: "ImportSpecifier",
  JSXAttribute: "JSXAttribute",
  JSXClosingElement: "JSXClosingElement",
  JSXElement: "JSXElement",
  JSXIdentifier: "JSXIdentifier",
  JSXMemberExpression: "JSXMemberExpression",
  JSXOpeningElement: "JSXOpeningElement",
  Literal: "Literal",
  ObjectExpression: "ObjectExpression",
  Property: "Property",
  TaggedTemplateExpression: "TaggedTemplateExpression",
});

/** Re-export the eslint-utils primitives the options build on. */
export const eslintUtils = { findVariable, ReferenceTracker, READ };

/**
 * Module specifiers that export the Lingui macros and components this rule
 * cares about. A real plugin would also let consumers extend this list (see the
 * README's note on testing-library's `utils-module` setting) so internal
 * re-export wrappers are recognised without type-aware linting.
 */
export const LINGUI_MODULES = new Set([
  "@lingui/react/macro",
  "@lingui/core/macro",
  "@lingui/macro",
  "@lingui/react",
  "@lingui/core",
]);

/**
 * Canonical JSX component names `require-explicit-id` guards, mapped to the
 * message id it reports for each. `<Trans>` reports `default`; the ICU
 * components (`Plural`, `Select`, `SelectOrdinal`) report `missingIdIcu`. This
 * mirrors the shipped rule's `LinguiTransQuery` + `LinguiIcuComponentQuery`
 * handlers.
 */
export const JSX_MESSAGE_IDS = new Map([
  ["Trans", "default"],
  ["Plural", "missingIdIcu"],
  ["Select", "missingIdIcu"],
  ["SelectOrdinal", "missingIdIcu"],
]);

/** Macro callables `require-explicit-id` guards (call + tagged-template forms). */
export const MACRO_NAMES = new Set(["t", "msg", "defineMessage"]);

/** Every canonical Lingui export name this rule targets. */
export const CANONICAL_NAMES = new Set([
  ...JSX_MESSAGE_IDS.keys(),
  ...MACRO_NAMES,
]);

/**
 * Shared message catalog — a verbatim copy of `require-explicit-id`'s messages
 * so a report from any variant is directly comparable to the shipped rule's.
 */
export const messages = {
  default: "Trans component requires an explicit 'id' attribute",
  missingIdIcu: "Lingui ICU component requires an explicit 'id' attribute",
  missingIdCall: "Macro function call requires an explicit 'id' property",
  noIdInTaggedTemplate:
    "Tagged template literal doesn't support 'id'. Use {{ fn }}({ id: '...', message: '...' }) instead",
};

/**
 * The check logic below is a faithful port of `require-explicit-id`'s reporting
 * decisions. It is deliberately shared by every variant: the POC compares
 * _targeting_ strategies (how a node is recognised as Lingui), so the
 * _checking_ (what counts as a violation once recognised) must be identical
 * everywhere.
 */

/**
 * Reports a JSX component (`<Trans>` / `<Plural>` / `<Select>` /
 * `<SelectOrdinal>`) that has no explicit `id` attribute. `canonical` selects
 * the message id, matching the shipped rule's split between the Trans and ICU
 * handlers.
 */
export function checkJSX(node, canonical, context) {
  const messageId = JSX_MESSAGE_IDS.get(canonical);

  // The caller only routes canonical JSX names here, so a missing entry would
  // be a bug in the targeting layer rather than user code.
  if (!messageId) {
    return;
  }

  const hasId = node.openingElement.attributes.some(
    (attr) =>
      attr.type === AST.JSXAttribute &&
      attr.name.type === AST.JSXIdentifier &&
      attr.name.name === "id",
  );

  if (!hasId) {
    context.report({ node, messageId });
  }
}

/** Reports a macro call (`t({...})`) whose object argument has no `id`. */
export function checkCall(node, context) {
  const arg = node.arguments[0];

  if (!arg || arg.type !== AST.ObjectExpression) {
    return;
  }

  const hasId = arg.properties.some(
    (prop) =>
      prop.type === AST.Property &&
      ((prop.key.type === AST.Identifier && prop.key.name === "id") ||
        (prop.key.type === AST.Literal && prop.key.value === "id")),
  );

  if (!hasId) {
    context.report({ node, messageId: "missingIdCall" });
  }
}

/**
 * Reports a tagged-template macro (`t`Hello``), which can never carry an `id`.
 * `taggedTemplate` is the `TaggedTemplateExpression`, `fnName` is the resolved
 * macro name used in the message.
 */
export function checkTaggedTemplate(taggedTemplate, fnName, context) {
  context.report({
    node: taggedTemplate,
    messageId: "noIdInTaggedTemplate",
    data: { fn: fnName },
  });
}

/**
 * Collects Lingui import bindings from a program body. Returns maps from the
 * _local_ identifier name (which may be an alias) back to the canonical Lingui
 * export name, split by usage site so callers can look up JSX vs. callable
 * names without re-checking.
 *
 * Namespace imports (`import * as macro`) are recorded separately because a
 * plain local-name lookup can't resolve `macro.Select` — see Option 3 for the
 * strategy that does.
 */
export function collectLinguiImports(programBody) {
  /** Local JSX component name -> canonical (`Trans` | `Plural` | `Select` | …). */
  const components = new Map();
  /** Local callable name -> canonical (`t` | `msg` | `defineMessage`). */
  const callables = new Map();
  /** Local namespace name (e.g. `macro`) for `import * as macro`. */
  const namespaces = new Set();

  for (const statement of programBody) {
    if (
      statement.type !== AST.ImportDeclaration ||
      typeof statement.source.value !== "string" ||
      !LINGUI_MODULES.has(statement.source.value)
    ) {
      continue;
    }

    // This import is from a Lingui module; record every specifier that maps to
    // a name the rule targets.
    for (const specifier of statement.specifiers) {
      if (specifier.type === AST.ImportNamespaceSpecifier) {
        namespaces.add(specifier.local.name);
        continue;
      }

      if (specifier.type !== AST.ImportSpecifier) {
        continue;
      }

      const imported =
        specifier.imported.type === AST.Identifier
          ? specifier.imported.name
          : specifier.imported.value;

      if (JSX_MESSAGE_IDS.has(imported)) {
        components.set(specifier.local.name, imported);
      } else if (MACRO_NAMES.has(imported)) {
        callables.set(specifier.local.name, imported);
      }
    }
  }

  return { components, callables, namespaces };
}

/** True when a file imports nothing this rule targets (enables early exit). */
export function hasNoLinguiImports({ components, callables, namespaces }) {
  return components.size === 0 && callables.size === 0 && namespaces.size === 0;
}

/**
 * Walks up from an identifier reference to the nearest enclosing node of one of
 * the given types. Used by Option 3 to turn a tracked _reference_ back into the
 * JSX / call / tagged-template node the check operates on.
 */
export function nearestAncestorOfType(node, types) {
  let current = node.parent;

  while (current) {
    if (types.has(current.type)) {
      return current;
    }

    current = current.parent;
  }

  return null;
}
