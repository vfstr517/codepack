// What -android and -ios pack. `only` uses the same format as the -only option.

// App code that can run on both platforms.
const SHARED = [
  'dart arb', // Flutter
  'js jsx ts tsx mjs cjs vue svelte html css scss sass less', // React Native, Ionic, NativeScript
  'cs fs xaml csproj fsproj razor', // .NET MAUI, Xamarin, Unity
  'shader hlsl glsl vert frag asmdef', // Unity and other games
  'gd tscn gdshader', // Godot
  'py kv buildozer.spec', // Kivy, BeeWare
  'lua', // Solar2D, Defold
  'qml pro pri', // Qt
  'pas dpr dfm fmx', // Delphi
  'hx', // Haxe
  'c cc cpp cxx h hh hpp inl rs go zig nim swift kt', // native libraries
  'json yaml yml toml proto graphql sq sql',
].join(' ');

const PLATFORMS = {
  android: {
    only: 'kts java scala groovy xml gradle properties aidl cmake CMakeLists.txt mk',
    ignore: [
      '.cxx/', '.externalNativeBuild/', 'captures/',
      // launcher icons and vector images
      '**/res/mipmap*/', '**/res/drawable*/ic_*.xml',
    ],
    // Kotlin Multiplatform folders and React Native files for the other platform.
    otherOnly: ['iosApp/', 'ios*Main/', 'ios*Test/', '*.ios.*'],
  },
  ios: {
    only: 'm mm pch metal modulemap plist storyboard xib xcconfig entitlements ' +
      'xcprivacy strings stringsdict xcstrings Podfile podspec',
    ignore: [
      'Pods/', 'Carthage/', 'DerivedData/', '.build/', '.swiftpm/', '.symlinks/', 'xcuserdata/',
      // icons, colors and Xcode's generated project files
      '*.xcassets/', '*.xcodeproj/', '*.xcworkspace/',
    ],
    otherOnly: ['androidApp/', 'android*Main/', 'android*Test/', '*.android.*'],
  },
};

/** Combines the chosen platforms, or returns null if there are none. */
export function platformRules(names) {
  if (!names.length) return null;
  const chosen = names.map((name) => PLATFORMS[name]);
  const single = names.length === 1;
  return {
    only: [SHARED, ...chosen.map((p) => p.only)].join(' ').toLowerCase().split(' '),
    ignore: [
      '.dart_tool/', '.expo/',
      ...chosen.flatMap((p) => p.ignore),
      ...(single ? chosen[0].otherOnly : []),
    ],

    /**
     * Is this the folder of a platform that was not asked for? The neighbours
     * decide, because a package can also be called `web` or `ios`.
     */
    isOtherPlatform(folder, siblings) {
      if (names.includes(folder)) return false;
      if (folder === 'android' || folder === 'ios') return siblings.has('android') && siblings.has('ios');
      return ['macos', 'windows', 'linux', 'web'].includes(folder) && siblings.has('pubspec.yaml');
    },
  };
}
