{
  description = "Text to diagrams for Japanese and English docs, as self-contained SVG and PNG without a browser";

  inputs.nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.xz";

  outputs =
    { self, nixpkgs }:
    let
      forAllSystems =
        f:
        nixpkgs.lib.genAttrs [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ] (
          system: f nixpkgs.legacyPackages.${system}
        );
    in
    {
      packages = forAllSystems (pkgs: rec {
        renmen = pkgs.callPackage ./nix/package.nix { };
        default = renmen;
      });

      overlays.default = final: _prev: { renmen = final.callPackage ./nix/package.nix { }; };

      # Builds renmen, runs its tests, and draws a diagram with the result.
      checks = forAllSystems (pkgs: {
        package = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      });
    };
}
