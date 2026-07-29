import {
  AST,
  checkCall,
  checkJSX,
  checkTaggedTemplate,
  collectLinguiImports,
  eslintUtils,
  hasNoLinguiImports,
  JSX_MESSAGE_IDS,
  LINGUI_MODULES,
  MACRO_NAMES,
  messages,
} from "./shared.mjs";

const { findVariable } = eslintUtils;

/**
 * Resolves `name` to its binding at `node`'s scope and returns the canonical
 * Lingui export it came from, or `null` when it isn't a Lingui import binding.
 *
 * This is the step a flat name map can't do: the scope manager returns the
 * binding that is actually live at the use site, so a local `const t = …` that
 * shadows an imported `t` resolves to the local variable (def type `Variable`)
 * and is correctly rejected here.
 */
function resolveLinguiBinding(scope, name, allowed) {
  const variable = findVariable(scope, name);
  const def = variable?.defs[0];

  if (!def || def.type !== "ImportBinding") {
    return null;
  }

  // `def.parent` is the ImportDeclaration; `def.node` is the specifier.
  if (
    def.parent?.type !== AST.ImportDeclaration ||
    typeof def.parent.source.value !== "string" ||
    !LINGUI_MODULES.has(def.parent.source.value) ||
    def.node.type !== AST.ImportSpecifier
  ) {
    return null;
  }

  const imported =
    def.node.imported.type === AST.Identifier
      ? def.node.imported.name
      : def.node.imported.value;

  return allowed.has(imported) ? imported : null;
}

/**
 * Option 2 — Scope-manager binding resolution (Options 1 + 2 hybrid).
 *
 * Uses Option 1's import scan for the early-exit performance win and to know
 * which local names are candidates (canonical names plus any aliases the file
 * introduced). For each candidate use site it then confirms the binding with
 * the scope manager, so aliases, non-Lingui look-alikes, _and_ local shadowing
 * are all resolved correctly within a file.
 *
 * The scope tree is already built by the parser, and resolution only runs on
 * the handful of nodes whose name is already a candidate, so the added cost is
 * a short walk up the scope chain per candidate node.
 *
 * Remaining gap: namespace access (`import * as macro; <macro.Select>`), which
 * isn't a bare identifier binding — see Option 3.
 */
export const option2ScopeBinding = {
  meta: { type: "problem", messages },
  create(context) {
    const imports = collectLinguiImports(context.sourceCode.ast.body);

    if (hasNoLinguiImports(imports)) {
      return {};
    }

    const { sourceCode } = context;

    // Candidate local names: canonical names catch the common case cheaply;
    // the imported locals additionally cover aliases (`Select as I18nSelect`).
    const componentCandidates = new Set([
      ...JSX_MESSAGE_IDS.keys(),
      ...imports.components.keys(),
    ]);
    const callableCandidates = new Set([
      ...MACRO_NAMES,
      ...imports.callables.keys(),
    ]);
    const jsxNames = new Set(JSX_MESSAGE_IDS.keys());

    return {
      JSXElement(node) {
        const name = node.openingElement.name;

        if (
          name.type !== AST.JSXIdentifier ||
          !componentCandidates.has(name.name)
        ) {
          return;
        }

        const canonical = resolveLinguiBinding(
          sourceCode.getScope(node),
          name.name,
          jsxNames,
        );

        if (canonical) {
          checkJSX(node, canonical, context);
        }
      },

      CallExpression(node) {
        if (
          node.callee.type !== AST.Identifier ||
          !callableCandidates.has(node.callee.name)
        ) {
          return;
        }

        const canonical = resolveLinguiBinding(
          sourceCode.getScope(node),
          node.callee.name,
          MACRO_NAMES,
        );

        if (canonical) {
          checkCall(node, context);
        }
      },

      TaggedTemplateExpression(node) {
        if (
          node.tag.type !== AST.Identifier ||
          !callableCandidates.has(node.tag.name)
        ) {
          return;
        }

        const canonical = resolveLinguiBinding(
          sourceCode.getScope(node),
          node.tag.name,
          MACRO_NAMES,
        );

        if (canonical) {
          checkTaggedTemplate(node, canonical, context);
        }
      },
    };
  },
};
