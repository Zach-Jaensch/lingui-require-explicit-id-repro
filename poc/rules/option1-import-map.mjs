import {
  AST,
  checkCall,
  checkJSX,
  checkTaggedTemplate,
  collectLinguiImports,
  hasNoLinguiImports,
  messages,
} from "./shared.mjs";

/**
 * Option 1 — Import-map bookkeeping.
 *
 * Collect Lingui import bindings once (from the AST already available in
 * `create()`), then match JSX/call/tagged-template nodes against the _local_
 * names those imports introduced. This fixes both baseline defects for the
 * common cases:
 *
 * - Aliases (`import { Select as I18nSelect }`) are caught because the map is
 *   keyed on the local name.
 * - Non-Lingui `<Select>` / `t` are ignored because they were never imported
 *   from a Lingui module.
 *
 * It also enables the headline performance win: when a file imports nothing
 * from Lingui, `create()` returns `{}` and registers no visitors at all, so the
 * majority of files in a typical codebase are skipped entirely — cheaper than
 * the baseline, which visits every `<Select>`/`t` everywhere.
 *
 * Known gaps (addressed by later options):
 *
 * - Namespace imports (`import * as macro; <macro.Select>`).
 * - Local shadowing (`const t = () => {}` re-binding an imported `t`), because a
 *   flat name map can't tell which binding is live at the use site.
 */
export const option1ImportMap = {
  meta: { type: "problem", messages },
  create(context) {
    const imports = collectLinguiImports(context.sourceCode.ast.body);

    // Early exit: nothing from Lingui in this file, so register no visitors.
    if (hasNoLinguiImports(imports)) {
      return {};
    }

    const { components, callables } = imports;

    return {
      JSXElement(node) {
        const name = node.openingElement.name;

        if (name.type === AST.JSXIdentifier && components.has(name.name)) {
          checkJSX(node, components.get(name.name), context);
        }
      },

      CallExpression(node) {
        if (
          node.callee.type === AST.Identifier &&
          callables.has(node.callee.name)
        ) {
          checkCall(node, context);
        }
      },

      TaggedTemplateExpression(node) {
        if (node.tag.type === AST.Identifier && callables.has(node.tag.name)) {
          checkTaggedTemplate(node, callables.get(node.tag.name), context);
        }
      },
    };
  },
};
