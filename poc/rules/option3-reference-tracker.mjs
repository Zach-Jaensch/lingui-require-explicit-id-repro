import {
  AST,
  checkCall,
  checkJSX,
  checkTaggedTemplate,
  eslintUtils,
  JSX_MESSAGE_IDS,
  LINGUI_MODULES,
  MACRO_NAMES,
  messages,
  nearestAncestorOfType,
} from "./shared.mjs";

const { ReferenceTracker, READ, findVariable } = eslintUtils;

/** Every canonical export the tracker follows: JSX components + macro callables. */
const TRACKED_NAMES = new Set([...JSX_MESSAGE_IDS.keys(), ...MACRO_NAMES]);

/**
 * ESM trait map: every tracked export across every Lingui module. The
 * `ReferenceTracker.ESM` marker per module is required — without it the tracker
 * treats the module as a CommonJS default import and silently ignores named ESM
 * imports like `import { Select }`.
 */
function buildTraitMap() {
  const exportTraits = { [ReferenceTracker.ESM]: true };

  for (const name of TRACKED_NAMES) {
    exportTraits[name] = { [READ]: true };
  }

  const traits = {};

  for (const module of LINGUI_MODULES) {
    traits[module] = exportTraits;
  }

  return traits;
}

const OPENING_OR_CLOSING = new Set([
  AST.JSXOpeningElement,
  AST.JSXClosingElement,
]);

const IMPORT_SPECIFIERS = new Set([
  AST.ImportSpecifier,
  AST.ImportDefaultSpecifier,
]);

/**
 * Option 3 — `ReferenceTracker` from `@eslint-community/eslint-utils`.
 *
 * Walks _outward_ from the tracked module exports to every reference, following
 * aliases, namespace member access (`macro.t(...)`), destructuring, and CJS
 * `require`. It is purpose-built for module-origin detection and is the
 * strategy used by eslint-plugin-n, -vue, and -unicorn.
 *
 * A subtlety of the API drives the shape of this rule: for a _named/default_
 * import the tracker yields the import specifier (the binding), while for a
 * _namespace_ import it yields each member-access usage. So specifier hits are
 * expanded to their binding's references to reach the real JSX/call/tag usage
 * nodes, and namespace hits are used directly. Results are de-duplicated
 * because a JSX element contributes both an opening- and closing-tag reference.
 *
 * Because it starts from the imports, a file with no Lingui import yields no
 * references and costs almost nothing — the same early-exit benefit as Options
 * 1/2, without an explicit guard.
 */
export const option3ReferenceTracker = {
  meta: { type: "problem", messages },
  create(context) {
    const { sourceCode } = context;
    const traits = buildTraitMap();

    return {
      "Program:exit"() {
        const tracker = new ReferenceTracker(
          sourceCode.scopeManager.globalScope,
        );
        const reported = new Set();

        for (const { node, path } of tracker.iterateEsmReferences(traits)) {
          const canonical = path.at(-1);

          if (IMPORT_SPECIFIERS.has(node.type)) {
            // Named/default import: expand the binding to its usage references.
            const variable = findVariable(
              sourceCode.getScope(node.local),
              node.local,
            );

            for (const reference of variable?.references ?? []) {
              handleUsage(reference.identifier, canonical, context, reported);
            }
          } else {
            // Namespace member access (`macro.t`): already a usage node.
            handleUsage(node, canonical, context, reported);
          }
        }
      },
    };
  },
};

/** Routes a usage node to the right check, guarding against double reports. */
function handleUsage(node, canonical, context, reported) {
  const target = JSX_MESSAGE_IDS.has(canonical)
    ? resolveJsxElement(node, canonical)
    : resolveCallableSite(node, canonical);

  if (!target || reported.has(target.node)) {
    return;
  }

  reported.add(target.node);
  target.check(context);
}

/**
 * `node` reads a JSX component name (`Trans` / `Select` / …) — a JSX name
 * identifier, or a member expression for a namespace import. Resolves it to the
 * enclosing JSX element, ignoring the reference that belongs to the closing
 * tag.
 */
function resolveJsxElement(node, canonical) {
  const tag = nearestAncestorOfType(node, OPENING_OR_CLOSING);

  if (
    tag?.type !== AST.JSXOpeningElement ||
    tag.parent?.type !== AST.JSXElement
  ) {
    return null;
  }

  const element = tag.parent;

  return {
    node: element,
    check: (context) => checkJSX(element, canonical, context),
  };
}

/**
 * `node` reads a macro (`t`/`msg`/`defineMessage`), either a bare identifier or
 * a namespace member expression. Only its use as a call callee or a
 * tagged-template tag is a violation site.
 */
function resolveCallableSite(node, canonical) {
  const parent = node.parent;

  if (parent?.type === AST.CallExpression && parent.callee === node) {
    return { node: parent, check: (context) => checkCall(parent, context) };
  }

  if (parent?.type === AST.TaggedTemplateExpression && parent.tag === node) {
    return {
      node: parent,
      check: (context) => checkTaggedTemplate(parent, canonical, context),
    };
  }

  return null;
}
