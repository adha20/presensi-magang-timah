import { Image } from "react-native";
import { withDeadline } from "./deadline";
import { validPhoto } from "./rules";

// Read the camera cache file itself. Android may add EXIF after producing camera Base64.
export function readPhoto(uri: string) {
  return withDeadline(readCameraFile(uri), 12000);
}

async function readCameraFile(uri: string) {
  if (!/^(file|content):\/\//.test(uri)) throw new Error("Invalid camera URI");
  const file = await new Promise<Blob>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("GET", uri);
    request.responseType = "blob";
    request.timeout = 10000;
    request.onerror = request.ontimeout = () => reject(new Error("Unreadable file"));
    request.onload = () => request.response ? resolve(request.response) : reject(new Error("Missing file"));
    request.send();
  });
  try {
    const bytes = file.size;
    if (!bytes || bytes > 2 * 1024 * 1024) throw new Error("Invalid size");
    const { width, height } = await Image.getSize(uri);
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Unreadable photo"));
      reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
      reader.readAsDataURL(file);
    });
    const end = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Unreadable JPEG"));
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.readAsArrayBuffer(file.slice(bytes - 2, bytes));
    });
    const jpeg = base64.startsWith("/9j/") && end[0] === 0xff && end[1] === 0xd9;
    if (!validPhoto(bytes, width, height, jpeg)) {
      throw new Error("Invalid JPEG");
    }
    return { uri, bytes, base64 };
  } finally {
    if ("close" in file && typeof file.close === "function") file.close();
  }
}
