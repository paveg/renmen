{
  lib,
  buildNpmPackage,
  importNpmLock,
}:
let
  manifest = lib.importJSON ../package.json;
in
buildNpmPackage {
  pname = manifest.name;
  inherit (manifest) version;
  src = lib.cleanSource ../.;

  # Each package is fetched by the hash in package-lock.json, so there is no hash to update here.
  npmDeps = importNpmLock { npmRoot = ../.; };
  inherit (importNpmLock) npmConfigHook;
  npmFlags = [ "--ignore-scripts" ];

  # A test runs this script, and the Linux sandbox has no /usr/bin/env.
  postPatch = ''
    patchShebangs bin
  '';

  doCheck = true;
  checkPhase = ''
    runHook preCheck
    npm run check
    npm test
    runHook postCheck
  '';

  # The installed command, from outside the source: it must find its fonts, syntax and wasm.
  doInstallCheck = true;
  installCheckPhase = ''
    runHook preInstallCheck
    cp examples/upload.ja.renmen "$TMPDIR/upload.renmen"
    (cd "$TMPDIR" && "$out/bin/renmen" upload.renmen --background && "$out/bin/renmen" syntax >/dev/null)
    cmp "$TMPDIR/upload.svg" docs/images/upload.ja.svg
    runHook postInstallCheck
  '';

  meta = {
    inherit (manifest) description;
    homepage = "https://github.com/paveg/renmen";
    # renmen is MIT; the fonts it ships are under the SIL Open Font License.
    license = with lib.licenses; [
      mit
      ofl
    ];
    mainProgram = "renmen";
  };
}
