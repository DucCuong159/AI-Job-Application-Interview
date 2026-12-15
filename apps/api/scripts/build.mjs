import path from "node:path";
import { build } from "esbuild";

const entryPoint = path.resolve(import.meta.dirname, "../src/main.ts");
const outfile = path.resolve(import.meta.dirname, "../dist/main.mjs");

const externalThirdPartyPlugin = {
  name: "external-third-party",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^[^./]/ }, (args) => {
      if (
        args.kind === "entry-point" ||
        path.isAbsolute(args.path) ||
        /^[A-Za-z]:[\\/]/.test(args.path)
      ) {
        return undefined;
      }
      if (args.path === "@career-os/shared" || args.path.startsWith("@career-os/shared/")) {
        return undefined;
      }
      if (args.path.startsWith("@/") || args.path === "@") {
        return undefined;
      }
      return { path: args.path, external: true };
    });
  }
};

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  plugins: [externalThirdPartyPlugin],
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'
  }
});
