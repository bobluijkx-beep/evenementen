import "server-only";
import QRCode from "qrcode";

/** QR-code voor een campagnelink: SVG (drukwerk, scherp op elk formaat) of een grote PNG. */
export async function campaignQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M" });
}

export async function campaignQrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: "png", margin: 2, width: 1024, errorCorrectionLevel: "M" });
}
