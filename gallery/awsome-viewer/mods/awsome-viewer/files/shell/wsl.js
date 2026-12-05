import { COPY_IMAGE, FETCH_IMAGE } from "./posix.js";
import { linux } from "./linux.js";

const GUEST = (n) => `"$(wslpath -u -- "$${n}")"`;

const COPY_IMAGE_WSL = `set -- "$1" ${GUEST(2)} "$3" "$4" "$([ -z "$5" ] || wslpath -u -- "$5")" "$6"
${COPY_IMAGE}`;

const FETCH_IMAGE_WSL = `set -- "$1" ${GUEST(2)}
out=$(
${FETCH_IMAGE}
) || exit $?
wslpath -m -- "$out"`;

export const wsl = {
  ...linux,

  copyImage: (src, cacheDir, start, ext, old, retain = false) => ({
    program: "sh",
    args: ["-c", COPY_IMAGE_WSL, "copy-image", src, cacheDir, start, ext, old, ...(retain ? ["retain"] : [])],
  }),
  fetchImage: (url, base) => ({ program: "sh", args: ["-c", FETCH_IMAGE_WSL, "fetch-image", url, base] }),
};
