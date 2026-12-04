import { existsSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const sourceExtensions = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

const requestedRoot = process.argv[2];
const projectRoot = requestedRoot ? resolve(requestedRoot) : repositoryRoot;
const failures = inspectProject(projectRoot);

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[client-boundaries] ${failure}`);
  }
  process.exitCode = 1;
} else {
  console.log("Client dependency and source boundary checks passed");
}

function inspectProject(root) {
  const failures = [];
  const tsconfigPath = join(root, "tsconfig.json");
  const boundaryConfigPath = join(root, "qa/client-boundaries.json");
  const configRead = ts.readConfigFile(tsconfigPath, ts.sys.readFile);

  if (configRead.error) {
    failures.push(formatTypeScriptDiagnostic(configRead.error, root));
    return failures;
  }

  const parsedConfig = ts.parseJsonConfigFileContent(
    configRead.config,
    ts.sys,
    root,
    undefined,
    tsconfigPath,
  );

  for (const diagnostic of parsedConfig.errors) {
    failures.push(formatTypeScriptDiagnostic(diagnostic, root));
  }

  let boundaryConfig;
  try {
    boundaryConfig = JSON.parse(readFileSync(boundaryConfigPath, "utf8"));
  } catch (error) {
    failures.push(`Unable to read qa/client-boundaries.json: ${error.message}`);
    return failures;
  }

  if (typeof boundaryConfig !== "object" || boundaryConfig === null || Array.isArray(boundaryConfig)) {
    failures.push("qa/client-boundaries.json must contain an object");
    return failures;
  }

  const additionalClientEntries = readStringList(
    boundaryConfig.additionalClientEntries,
    "additionalClientEntries",
    failures,
  );
  const sharedPackageAllowlist = new Set(
    readStringList(boundaryConfig.sharedPackageAllowlist, "sharedPackageAllowlist", failures),
  );
  const providerPackages = new Set(
    readStringList(boundaryConfig.providerPackages ?? [], "providerPackages", failures),
  );
  const sourcePaths = findSourceFiles(root, parsedConfig.fileNames);
  const sourceFiles = new Map();

  for (const filePath of sourcePaths) {
    readSourceFile(filePath, sourceFiles);
  }

  const clientEntries = new Set();
  for (const [filePath, sourceFile] of sourceFiles) {
    if (hasUseClientDirective(sourceFile)) {
      clientEntries.add(filePath);
    }
  }

  for (const filePath of findInstrumentationClientFiles(root)) {
    clientEntries.add(filePath);
    sourcePaths.add(filePath);
    readSourceFile(filePath, sourceFiles);
  }

  for (const entry of additionalClientEntries) {
    const filePath = resolve(root, entry);
    if (
      isAbsolute(entry) ||
      !isWithin(root, filePath) ||
      !ts.sys.fileExists(filePath) ||
      !sourceExtensions.has(extname(filePath))
    ) {
      failures.push(`Invalid additional browser entry ${JSON.stringify(entry)} in qa/client-boundaries.json`);
      continue;
    }
    clientEntries.add(filePath);
    sourcePaths.add(filePath);
    readSourceFile(filePath, sourceFiles);
  }

  const project = {
    root,
    compilerOptions: parsedConfig.options,
    sourceFiles,
    sharedPackageAllowlist,
    providerPackages,
    failures,
  };

  for (const entry of clientEntries) {
    checkClientClosure(entry, project);
  }

  for (const filePath of sourcePaths) {
    const sourceFile = sourceFiles.get(filePath);
    if (!sourceFile) {
      continue;
    }
    checkInlineDisableDirectives(sourceFile, root, failures);

    if (isWithin(join(root, "src/shared"), filePath)) {
      checkSharedDependencies(filePath, project);
    }

    if (
      isWithin(join(root, "app"), filePath) &&
      !isWithin(join(root, "app/api"), filePath) &&
      !isPageOrLayout(filePath, root)
    ) {
      checkAppServerImports(filePath, project);
    }
  }

  for (const pageEntry of sourcePaths) {
    if (isPageOrLayout(pageEntry, root)) {
      checkPageClosure(pageEntry, project);
    }
  }

  return unique(failures);
}

function readStringList(value, fieldName, failures) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    failures.push(`qa/client-boundaries.json field ${fieldName} must be an array of strings`);
    return [];
  }
  return value;
}

function findSourceFiles(root, configuredFiles) {
  const files = new Set(
    configuredFiles
      .map((filePath) => resolve(filePath))
      .filter((filePath) => isWithin(root, filePath) && !isGeneratedSource(filePath, root)),
  );
  const sourceDirectories = ["app", "electron", "service", "src", "tests", "qa"];

  for (const directory of sourceDirectories) {
    const directoryPath = join(root, directory);
    if (!ts.sys.directoryExists(directoryPath)) {
      continue;
    }
    for (const filePath of ts.sys.readDirectory(directoryPath, [...sourceExtensions], undefined, ["**/*"])) {
      files.add(resolve(filePath));
    }
  }

  for (const filePath of ts.sys.readDirectory(root, [...sourceExtensions], undefined, ["*"], 1)) {
    files.add(resolve(filePath));
  }

  return files;
}

function isGeneratedSource(filePath, root) {
  return relative(root, filePath)
    .split(sep)
    .some((part) => ["node_modules", ".next", "dist", ".git"].includes(part));
}

function findInstrumentationClientFiles(root) {
  const extensions = [".ts", ".tsx", ".js", ".jsx"];
  return ["", "src"]
    .flatMap((directory) =>
      extensions.map((extension) => join(root, directory, `instrumentation-client${extension}`)),
    )
    .filter((filePath) => existsSync(filePath));
}

function readSourceFile(filePath, sourceFiles) {
  const normalizedPath = resolve(filePath);
  if (sourceFiles.has(normalizedPath) || !existsSync(normalizedPath)) {
    return sourceFiles.get(normalizedPath);
  }

  const sourceText = readFileSync(normalizedPath, "utf8").replace(/^\uFEFF/, "");
  const sourceFile = ts.createSourceFile(
    normalizedPath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.getScriptKindFromFileName(normalizedPath),
  );
  sourceFiles.set(normalizedPath, sourceFile);
  return sourceFile;
}

function hasUseClientDirective(sourceFile) {
  for (const statement of sourceFile.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) {
      return false;
    }
    if (statement.expression.text === "use client") {
      return true;
    }
  }
  return false;
}

function checkClientClosure(entry, project) {
  const { root, failures } = project;
  walkDependencyClosure(entry, project, "client", (sourceFile, reference, resolvedPath, chain) => {
    const violation = clientDependencyViolation(reference.specifier, resolvedPath, root);
    if (violation) {
      failures.push(
        formatDependencyFailure("client", entry, sourceFile, reference, root, violation, resolvedPath, chain),
      );
    }
  });
}

function walkDependencyClosure(entry, project, nonLiteralImportKind, inspectReference) {
  const { root, compilerOptions, sourceFiles, failures } = project;
  const visited = new Set();
  const pending = [{ filePath: entry, chain: [entry] }];

  while (pending.length > 0) {
    const current = pending.pop();
    if (visited.has(current.filePath)) {
      continue;
    }
    visited.add(current.filePath);

    const sourceFile = readSourceFile(current.filePath, sourceFiles);
    if (!sourceFile) {
      continue;
    }

    for (const reference of getModuleReferences(
      sourceFile,
      failures,
      root,
      entry,
      current.chain,
      nonLiteralImportKind,
    )) {
      const resolvedPath = resolveModulePath(reference.specifier, current.filePath, compilerOptions);
      inspectReference(sourceFile, reference, resolvedPath, current.chain);

      if (resolvedPath && isProjectSource(resolvedPath, root) && sourceExtensions.has(extname(resolvedPath))) {
        pending.push({ filePath: resolvedPath, chain: [...current.chain, resolvedPath] });
      }
    }
  }
}

function checkSharedDependencies(filePath, project) {
  const { root, sharedPackageAllowlist, failures } = project;
  visitDirectDependencies(filePath, project, "shared", (sourceFile, reference, resolvedPath) => {
    const packageName = resolvedPackageName(reference.specifier, resolvedPath);
    let reason;

    if (isBuiltin(reference.specifier)) {
      reason = "src/shared cannot depend on Node.js built-ins";
    } else if (isElectron(reference.specifier, resolvedPath) || isSqlite(reference.specifier, resolvedPath, root)) {
      reason = "src/shared cannot depend on Electron or SQLite";
    } else if (
      resolvedPath &&
      !isExternalPackagePath(resolvedPath) &&
      !isWithin(join(root, "src/shared"), resolvedPath)
    ) {
      reason = "src/shared may depend only on src/shared modules";
    } else if (packageName && !sharedPackageAllowlist.has(packageName)) {
      reason = `src/shared package ${packageName} is not on the approved allowlist`;
    }

    if (reason) {
      failures.push(
        formatDependencyFailure("shared", filePath, sourceFile, reference, root, reason, resolvedPath, [filePath]),
      );
    }
  });
}

function checkAppServerImports(filePath, project) {
  const { root, failures } = project;
  walkDependencyClosure(filePath, project, "app", (sourceFile, reference, resolvedPath, chain) => {
    if (isServerPath(resolvedPath, root)) {
      failures.push(
        formatDependencyFailure(
          "app",
          filePath,
          sourceFile,
          reference,
          root,
          "only app/api may depend on src/server",
          resolvedPath,
          chain,
        ),
      );
    }
  });
}

function visitDirectDependencies(filePath, project, nonLiteralImportKind, inspectReference) {
  const { root, compilerOptions, sourceFiles, failures } = project;
  const sourceFile = sourceFiles.get(filePath);
  if (!sourceFile) {
    return;
  }

  for (const reference of getModuleReferences(
    sourceFile,
    failures,
    root,
    filePath,
    [filePath],
    nonLiteralImportKind,
  )) {
    const resolvedPath = resolveModulePath(reference.specifier, filePath, compilerOptions);
    inspectReference(sourceFile, reference, resolvedPath);
  }
}

function checkPageClosure(pageEntry, project) {
  const { root, failures } = project;
  walkDependencyClosure(pageEntry, project, "page or layout", (sourceFile, reference, resolvedPath, chain) => {
    const violation = pageDependencyViolation(
      reference.specifier,
      resolvedPath,
      root,
      project.providerPackages,
    );
    if (violation) {
      failures.push(
        formatDependencyFailure(
          "page or layout",
          pageEntry,
          sourceFile,
          reference,
          root,
          violation,
          resolvedPath,
          chain,
        ),
      );
    }
  });
}

function getModuleReferences(sourceFile, failures, root, entry, chain, nonLiteralImportKind) {
  const references = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
        references.push({ specifier: node.moduleSpecifier.text, node: node.moduleSpecifier });
      }
    }

    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      references.push({ specifier: node.argument.literal.text, node: node.argument.literal });
    }

    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteralLike(argument)) {
        references.push({ specifier: argument.text, node: argument });
      } else if (nonLiteralImportKind) {
        failures.push(
          formatLocationFailure(
            nonLiteralImportKind,
            entry,
            sourceFile,
            node,
            root,
            `non-literal dynamic import in ${nonLiteralImportKind} dependency closure`,
            chain,
          ),
        );
      }
    }

    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require" &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      references.push({ specifier: node.arguments[0].text, node: node.arguments[0] });
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return references;
}

function checkInlineDisableDirectives(sourceFile, root, failures) {
  const languageVariant = sourceFile.languageVariant;
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, languageVariant, sourceFile.text);

  while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
    const token = scanner.getToken();
    if (token !== ts.SyntaxKind.SingleLineCommentTrivia && token !== ts.SyntaxKind.MultiLineCommentTrivia) {
      continue;
    }
    if (!isLintDisableDirective(scanner.getTokenText())) {
      continue;
    }

    const { line } = sourceFile.getLineAndCharacterOfPosition(scanner.getTokenPos());
    failures.push(
      `${displayPath(sourceFile.fileName, root)}:${line + 1} contains an eslint-disable directive`,
    );
  }
}

function isLintDisableDirective(commentText) {
  const contents = commentText
    .replace(/^\/\//, "")
    .replace(/^\/\*+/, "")
    .replace(/\*+\/$/, "");
  return /(?:^|\n)\s*\*?\s*eslint-disable(?:-line|-next-line)?(?=\s|$)/.test(contents);
}

function clientDependencyViolation(specifier, resolvedPath, root) {
  if (isBuiltin(specifier)) {
    return "Node.js built-in module is forbidden in the browser dependency closure";
  }
  if (isElectron(specifier, resolvedPath) || isWithin(join(root, "electron"), resolvedPath)) {
    return "Electron dependency is forbidden in the browser dependency closure";
  }
  if (isSqlite(specifier, resolvedPath, root)) {
    return "SQLite dependency is forbidden in the browser dependency closure";
  }
  if (isServerPath(resolvedPath, root)) {
    return "src/server dependency is forbidden in the browser dependency closure";
  }
  return undefined;
}

function pageDependencyViolation(specifier, resolvedPath, root, providerPackages) {
  if (isServerPath(resolvedPath, root)) {
    return "page and layout dependencies may not reach src/server";
  }
  if (isSqlite(specifier, resolvedPath, root)) {
    return "page and layout dependencies may not reach SQLite";
  }
  if (providerPackages.has(resolvedPackageName(specifier, resolvedPath))) {
    return "page and layout dependencies may not reach model Provider packages";
  }
  return undefined;
}

function isSqlite(specifier, resolvedPath, root) {
  const packageName = resolvedPackageName(specifier, resolvedPath);
  return (
    specifier === "better-sqlite3" ||
    specifier.startsWith("better-sqlite3/") ||
    packageName === "better-sqlite3" ||
    specifier === "node:sqlite" ||
    (resolvedPath && isWithin(join(root, "src/server/persistence/sqlite"), resolvedPath))
  );
}

function isElectron(specifier, resolvedPath) {
  return (
    specifier === "electron" ||
    specifier.startsWith("electron/") ||
    resolvedPackageName(specifier, resolvedPath) === "electron"
  );
}

function isServerPath(filePath, root) {
  return Boolean(filePath && isWithin(join(root, "src/server"), filePath));
}

function isPageOrLayout(filePath, root) {
  const relativePath = displayPath(filePath, root);
  return relativePath.startsWith("app/") && /(?:^|\/)(?:page|layout)\.[cm]?[jt]sx?$/.test(relativePath);
}

function resolveModulePath(specifier, containingFile, compilerOptions) {
  const result = ts.resolveModuleName(specifier, containingFile, compilerOptions, ts.sys).resolvedModule;
  return result ? resolve(result.resolvedFileName) : undefined;
}

function resolvedPackageName(specifier, resolvedPath) {
  if (resolvedPath) {
    const parts = resolvedPath.split(sep);
    const nodeModulesIndex = parts.lastIndexOf("node_modules");
    if (nodeModulesIndex >= 0) {
      const packageParts = parts.slice(nodeModulesIndex + 1);
      return packageParts[0]?.startsWith("@")
        ? packageParts.slice(0, 2).join("/")
        : packageParts[0];
    }
    return undefined;
  }

  if (specifier.startsWith(".") || specifier.startsWith("/") || isBuiltin(specifier)) {
    return undefined;
  }

  return specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];
}

function isProjectSource(filePath, root) {
  return isWithin(root, filePath) && !relative(root, filePath).split(sep).includes("node_modules");
}

function isExternalPackagePath(filePath) {
  return filePath.split(sep).includes("node_modules");
}

function isWithin(parent, child) {
  if (!child) {
    return false;
  }
  const path = relative(parent, child);
  return path === "" || (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

function displayPath(filePath, root) {
  return relative(root, filePath).split(sep).join("/");
}

function formatDependencyFailure(kind, entry, sourceFile, reference, root, reason, resolvedPath, chain) {
  const prefix = formatFailurePrefix(kind, entry, sourceFile, reference.node, root);
  const target = resolvedPath ? ` target=${displayPath(resolvedPath, root)}` : "";
  const path = chain.map((filePath) => displayPath(filePath, root)).join(" -> ");
  return `${prefix} dependency=${reference.specifier}${target} reason=${reason} path=${path}`;
}

function formatLocationFailure(kind, entry, sourceFile, node, root, reason, chain) {
  const prefix = formatFailurePrefix(kind, entry, sourceFile, node, root);
  const path = chain.map((filePath) => displayPath(filePath, root)).join(" -> ");
  return `${prefix} reason=${reason} path=${path}`;
}

function formatFailurePrefix(kind, entry, sourceFile, node, root) {
  const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  const entryLabel = dependencyEntryLabel(kind);
  return `${kind} dependency violation ${entryLabel}=${displayPath(entry, root)} file=${displayPath(sourceFile.fileName, root)}:${line + 1}`;
}

function dependencyEntryLabel(kind) {
  if (kind === "page or layout") {
    return "page or layout entry";
  }
  if (kind === "app") {
    return "app entry";
  }
  if (kind === "shared") {
    return "shared module";
  }
  return "entry";
}

function formatTypeScriptDiagnostic(diagnostic, root) {
  const location = diagnostic.file
    ? `${displayPath(diagnostic.file.fileName, root)}:${diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1} `
    : "";
  return `${location}${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`;
}

function unique(items) {
  return [...new Set(items)];
}
