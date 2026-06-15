const CONTENT_TYPE_SUFFIXES = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "image/tiff": ".tif",
};

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

export const MAX_IMAGE_WIDTH = 605;

export async function fetchHtml(url, headers) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`请求页面失败：HTTP ${response.status}`);
  }

  return response.text();
}

export async function downloadImage(imageUrl, headers) {
  const response = await fetch(imageUrl, {
    headers,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`下载图片失败：HTTP ${response.status}`);
  }

  const contentType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  const source = Buffer.from(await response.arrayBuffer());
  return prepareImageForDocx({
    source,
    contentType,
    suffix: inferSuffix(imageUrl, contentType),
  });
}

export async function prepareImageForDocx({ source, contentType, suffix }) {
  const sourceType = imageTypeFromSuffix(suffix) || imageTypeFromContentType(contentType);

  if (sourceType === "webp" || sourceType === "unknown") {
    const converted = await convertImageToPng(source);
    return {
      data: converted,
      contentType: "image/png",
      type: "png",
      dimensions: fitDimensions(readImageDimensions(converted), MAX_IMAGE_WIDTH),
    };
  }

  return {
    data: source,
    contentType: contentType || `image/${sourceType}`,
    type: sourceType,
    dimensions: fitDimensions(readImageDimensions(source), MAX_IMAGE_WIDTH),
  };
}

export function inferSuffix(url, contentType) {
  try {
    const suffix = new URL(url).pathname.match(/\.[A-Za-z0-9]+$/)?.[0].toLowerCase();
    if (suffix) {
      return suffix;
    }
  } catch {
    // Ignore invalid URLs; fall back to content type.
  }

  return CONTENT_TYPE_SUFFIXES[contentType] || ".img";
}

export function fitDimensions(dimensions, maxWidth) {
  if (!dimensions || !dimensions.width || !dimensions.height) {
    return { width: maxWidth, height: Math.round(maxWidth * 0.75) };
  }

  if (dimensions.width <= maxWidth) {
    return dimensions;
  }

  return {
    width: maxWidth,
    height: Math.round((dimensions.height / dimensions.width) * maxWidth),
  };
}

export function readImageDimensions(buffer) {
  if (isPng(buffer)) {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  if (isGif(buffer)) {
    return {
      width: buffer.readUInt16LE(6),
      height: buffer.readUInt16LE(8),
    };
  }

  if (isJpeg(buffer)) {
    return readJpegDimensions(buffer);
  }

  if (isWebp(buffer)) {
    return readWebpDimensions(buffer);
  }

  return null;
}

function imageTypeFromSuffix(suffix) {
  switch (String(suffix || "").toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "jpg";
    case ".png":
      return "png";
    case ".gif":
      return "gif";
    case ".webp":
      return "webp";
    default:
      return "unknown";
  }
}

function imageTypeFromContentType(contentType) {
  switch (contentType) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/gif":
      return "gif";
    case "image/webp":
      return "webp";
    default:
      return "unknown";
  }
}

async function convertImageToPng(buffer) {
  let sharp;
  try {
    sharp = (await import("sharp")).default;
  } catch (error) {
    throw new Error("缺少图片转换依赖 sharp，请先执行 npm install 后重试。");
  }

  return sharp(buffer).png().toBuffer();
}

function isPng(buffer) {
  return buffer.length >= 24 && buffer.toString("hex", 0, 8) === "89504e470d0a1a0a";
}

function isGif(buffer) {
  return buffer.length >= 10 && ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6));
}

function isJpeg(buffer) {
  return buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8;
}

function isWebp(buffer) {
  return buffer.length >= 16 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
}

function readJpegDimensions(buffer) {
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }
  return null;
}

function readWebpDimensions(buffer) {
  const chunkType = buffer.toString("ascii", 12, 16);

  if (chunkType === "VP8X" && buffer.length >= 30) {
    return {
      width: 1 + buffer.readUIntLE(24, 3),
      height: 1 + buffer.readUIntLE(27, 3),
    };
  }

  if (chunkType === "VP8 " && buffer.length >= 30) {
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }

  if (chunkType === "VP8L" && buffer.length >= 25) {
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  return null;
}
