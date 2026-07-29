import {
  AST,
  checkCall,
  checkJSX,
  checkTaggedTemplate,
  messages,
} from "./shared.mjs";

/**
 * Option 0 — Baseline (name selectors only).
 *
 * A faithful reimplementation of `eslint-plugin-lingui`'s `require-explicit-id`
 * targeting: it matches `<Trans>`, the ICU components
 * `<Plural>`/`<Select>`/`<SelectOrdinal>`, `t()/msg()/defineMessage()` calls,
 * and `t`…`` tagged templates purely by identifier name, with no knowledge of
 * where those names came from. This is the reference the other options are
 * compared against, and its violation counts match the shipped rule (see the
 * root README's `npm run lint` reproduction).
 *
 * Known defects reproduced here on purpose:
 *
 * - False positive: flags any `<Select>` / `<Trans>` / `t` even when it is a
 *   plain UI component or an unrelated i18n helper (the repro's headline bug).
 * - False negative: misses aliased imports (`import { Select as I18nSelect }`),
 *   because the local name no longer matches the selector.
 */
export const baseline = {
  meta: { type: "problem", messages },
  create(context) {
    return {
      "JSXElement[openingElement.name.name=Trans]"(node) {
        checkJSX(node, "Trans", context);
      },

      ":matches(JSXElement[openingElement.name.name=Plural], JSXElement[openingElement.name.name=SelectOrdinal], JSXElement[openingElement.name.name=Select])"(
        node,
      ) {
        checkJSX(node, node.openingElement.name.name, context);
      },

      ":matches(CallExpression[callee.name=t], CallExpression[callee.name=msg], CallExpression[callee.name=defineMessage])"(
        node,
      ) {
        checkCall(node, context);
      },

      ":matches(TaggedTemplateExpression[tag.name=t], TaggedTemplateExpression[tag.name=msg], TaggedTemplateExpression[tag.name=defineMessage])"(
        node,
      ) {
        const fnName =
          node.tag.type === AST.Identifier ? node.tag.name : "function";

        checkTaggedTemplate(node, fnName, context);
      },
    };
  },
};
