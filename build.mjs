import esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const deployFlag = process.argv.includes("--deploy");
const watchFlag = process.argv.includes("--watch");
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(rootDir, "dist");
const DIST_FILES = ["index.js", "style.css", "manifest.json"];

/** Resolve Spicetify's userdata directory across Linux, macOS, and Windows. */
function resolveSpicetifyUserdataDir() {
  try {
    const out = execFileSync("spicetify", ["path", "userdata"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (out) return out;
  } catch {
    // Fall back to standard OS paths if spicetify CLI is unavailable in PATH.
  }

  if (process.platform === "win32") {
    const appData =
      process.env.APPDATA || path.join(process.env.USERPROFILE || os.homedir(), "AppData", "Roaming");
    return path.join(appData, "spicetify");
  }

  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdgConfig, "spicetify");
}

const spicetifyCustomAppsRoot =
  process.env.SPICETIFY_CUSTOM_APPS_DIR || path.join(resolveSpicetifyUserdataDir(), "CustomApps");
const spicetifyCustomAppDir = path.join(spicetifyCustomAppsRoot, "playlist-studio");

fs.mkdirSync(distDir, { recursive: true });

// Bridge React / ReactDOM imports to Spotify's runtime Spicetify.React & Spicetify.ReactDOM
const spicetifyReactPlugin = {
  name: "spicetify-react-external",
  setup(build) {
    build.onResolve({ filter: /^react$/ }, () => ({
      path: "react",
      namespace: "spicetify-react",
    }));
    build.onResolve({ filter: /^react-dom$/ }, () => ({
      path: "react-dom",
      namespace: "spicetify-react-dom",
    }));
    build.onLoad({ filter: /.*/, namespace: "spicetify-react" }, () => ({
      contents: "module.exports = Spicetify.React;",
      loader: "js",
    }));
    build.onLoad({ filter: /.*/, namespace: "spicetify-react-dom" }, () => ({
      contents: "module.exports = Spicetify.ReactDOM;",
      loader: "js",
    }));
  },
};

function deployDistFiles(files = DIST_FILES) {
  if (!deployFlag) return;
  fs.mkdirSync(spicetifyCustomAppDir, { recursive: true });
  for (const file of files) {
    fs.copyFileSync(path.join(distDir, file), path.join(spicetifyCustomAppDir, file));
  }
  console.log(`Deployed to ${spicetifyCustomAppDir}`);
}

function copyStaticAssets() {
  fs.copyFileSync(path.join(rootDir, "src", "style.css"), path.join(distDir, "style.css"));
  fs.copyFileSync(path.join(rootDir, "manifest.json"), path.join(distDir, "manifest.json"));
}

function writeBuildOutputs(result) {
  const bundledJs = result.outputFiles?.[0]?.text;
  if (!bundledJs) return;

  const finalJs = `${bundledJs}\nconst render=()=>playlistDstudio.default();\n`;
  fs.writeFileSync(path.join(distDir, "index.js"), finalJs, "utf8");
  copyStaticAssets();

  console.log(`Built dist/index.js (${(finalJs.length / 1024).toFixed(1)} KB)`);
  deployDistFiles();
}

const buildOutputPlugin = {
  name: "playlist-studio-output",
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) return;
      writeBuildOutputs(result);
    });
  },
};

const esbuildOptions = {
  entryPoints: [path.join(rootDir, "src", "index.tsx")],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "playlistDstudio",
  platform: "browser",
  target: ["chrome120"],
  jsxFactory: "Spicetify.React.createElement",
  jsxFragment: "Spicetify.React.Fragment",
  plugins: [spicetifyReactPlugin, buildOutputPlugin],
  minify: true,
  legalComments: "none",
};

if (watchFlag) {
  const ctx = await esbuild.context(esbuildOptions);
  await ctx.watch();

  const watchers = [
    [path.join(rootDir, "src", "style.css"), "style.css"],
    [path.join(rootDir, "manifest.json"), "manifest.json"],
  ].map(([srcPath, distName]) =>
    fs.watch(srcPath, () => {
      try {
        fs.copyFileSync(srcPath, path.join(distDir, distName));
        deployDistFiles([distName]);
      } catch (err) {
        console.error(`Failed to sync ${distName}:`, err);
      }
    })
  );

  const shutdown = async () => {
    for (const w of watchers) w.close();
    await ctx.dispose();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  console.log("Watching for changes...");
} else {
  const result = await esbuild.build(esbuildOptions);
  if (result.errors.length > 0) {
    process.exit(1);
  }
}
