/**
 * [INPUT]: 读取宿主项目的依赖声明与 CLI 安装位置。
 * [OUTPUT]: 为打包器选择 Expo、RN 或 Taro CLI。
 * [POS]: 确保 Expo Harmony Router 使用能生成路由上下文的 Metro 入口。
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { satisfies } from 'compare-versions';
import fs from 'fs';
import path from 'path';
import { t } from './utils/i18n';

export interface BundleCliOptions {
  taro?: boolean;
  expo?: boolean;
  rncli?: boolean;
}

const dependencyFields = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

type ResolvedExpoCli = {
  cliPath: string;
  usingExpo: boolean;
};

export function hasProjectDependency(
  dependencyName: string,
  projectRoot = process.cwd(),
): boolean {
  try {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    return dependencyFields.some((field) => {
      const dependencies = packageJson[field];
      if (typeof dependencies !== 'object' || dependencies === null) {
        return false;
      }
      return dependencyName in dependencies;
    });
  } catch {
    return false;
  }
}

export function resolveExpoCli(projectRoot = process.cwd()): ResolvedExpoCli {
  if (!hasProjectDependency('expo', projectRoot)) {
    return {
      cliPath: '',
      usingExpo: false,
    };
  }

  try {
    const searchPaths = [projectRoot];

    try {
      const expoPackageJsonPath = require.resolve('expo/package.json', {
        paths: [projectRoot],
      });
      searchPaths.unshift(path.dirname(expoPackageJsonPath));
    } catch {
      // expo 包不存在，忽略
    }

    const cliPath = require.resolve('@expo/cli', {
      paths: searchPaths,
    });
    const expoCliVersion = JSON.parse(
      fs.readFileSync(
        require.resolve('@expo/cli/package.json', {
          paths: searchPaths,
        }),
        'utf8',
      ),
    ).version;

    if (!satisfies(expoCliVersion, '>= 0.10.17')) {
      return {
        cliPath: '',
        usingExpo: false,
      };
    }

    return {
      cliPath,
      usingExpo: true,
    };
  } catch {
    return {
      cliPath: '',
      usingExpo: false,
    };
  }
}

export function selectBundleCli(
  cli: BundleCliOptions,
  platform: string,
  projectRoot = process.cwd(),
) {
  const harmonyRouter =
    platform === 'harmony' &&
    (hasProjectDependency('expo-router', projectRoot) ||
      hasProjectDependency('@expo-harmony/expo-router', projectRoot));

  if (cli.expo || (!cli.taro && !cli.rncli)) {
    const expo = resolveExpoCli(projectRoot);
    if (expo.usingExpo) return expo;
  }
  if (harmonyRouter) throw new Error(t('expoHarmonyRouterRequiresExpo'));

  const resolve = (name: string) =>
    require.resolve(name, { paths: [projectRoot] });
  if (cli.taro && !cli.expo) {
    try {
      return { cliPath: resolve('@tarojs/cli/bin/taro'), usingExpo: false };
    } catch {
      const expo = resolveExpoCli(projectRoot);
      if (expo.usingExpo) return expo;
    }
  }
  try {
    return {
      cliPath: resolve('react-native/local-cli/cli.js'),
      usingExpo: false,
    };
  } catch {
    return {
      cliPath: resolve('@react-native-community/cli/build/bin.js'),
      usingExpo: false,
    };
  }
}
