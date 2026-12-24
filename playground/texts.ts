import checkoutJa from "../examples/checkout.ja.renmen";
import checkout from "../examples/checkout.renmen";
import cloudJa from "../examples/cloud.ja.renmen";
import cloud from "../examples/cloud.renmen";
import offlineJa from "../examples/offline.ja.renmen";
import offline from "../examples/offline.renmen";
import signinJa from "../examples/signin.ja.renmen";
import signin from "../examples/signin.renmen";
import uploadJa from "../examples/upload.ja.renmen";
import upload from "../examples/upload.renmen";
import type { Example, Lang } from "./copy.ts";

export const TEXTS: Record<Lang, Record<Example, string>> = {
  en: { upload, signin, cloud, checkout, offline },
  ja: { upload: uploadJa, signin: signinJa, cloud: cloudJa, checkout: checkoutJa, offline: offlineJa },
};
