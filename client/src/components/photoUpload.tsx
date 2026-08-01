import React, { useState, useEffect } from "react";
import { Upload, Button, message, Alert } from "antd";
import { CameraOutlined, UploadOutlined } from "@ant-design/icons";
import type { UploadFile, UploadProps } from "antd";
import { extractFromPhoto, type ExtractionResponse } from "../utils/photoApi";

const ALLOWED_FILE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

// Note: HEIC/HEIF not in the list because modern browsers (iOS Safari, Chrome, etc.)
// automatically convert HEIC photos to JPEG when uploading through web file inputs.
// Users can still upload photos taken on iOS devices - they're just pre-converted by the browser.

/**
 * Check if the device has camera capabilities
 */
const checkCameraCapability = async (): Promise<boolean> => {
  // Check if MediaDevices API is available
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return false;
  }

  try {
    // Check if camera permissions are available (doesn't request permission)
    const devices = await navigator.mediaDevices.enumerateDevices();
    const hasVideoInput = devices.some((device) => device.kind === "videoinput");
    return hasVideoInput;
  } catch (error) {
    console.warn("Could not check camera capability:", error);
    return false;
  }
};

/**
 * Detect if the current device is a mobile device
 */
const isMobileDevice = (): boolean => {
  // Check user agent
  const userAgentCheck = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );

  // Check for touch support
  const touchCheck = "ontouchstart" in window || navigator.maxTouchPoints > 0;

  // Check screen size (mobile typically < 768px)
  const screenCheck = window.innerWidth < 768;

  // Device is mobile if user agent matches OR (has touch AND small screen)
  return userAgentCheck || (touchCheck && screenCheck);
};

export interface PhotoUploadProps {
  onExtractionComplete: (result: ExtractionResponse) => void;
  onExtractionError?: (error: string) => void;
}

/**
 * PhotoUpload component for uploading filament label photos.
 *
 * Features:
 * - File upload from device storage
 * - Camera capture on mobile devices
 * - File validation (type and size)
 * - Loading state during LLM extraction
 * - Error handling
 */
export const PhotoUpload: React.FC<PhotoUploadProps> = ({ onExtractionComplete, onExtractionError }) => {
  const [uploading, setUploading] = useState(false);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [hasCameraCapability, setHasCameraCapability] = useState(false);
  const [showCameraButton, setShowCameraButton] = useState(false);

  // Check camera capability on mount
  useEffect(() => {
    const checkCapability = async () => {
      const isMobile = isMobileDevice();
      const hasCamera = await checkCameraCapability();

      // Show camera button if: (mobile device AND has camera) OR (desktop with camera)
      setHasCameraCapability(hasCamera);
      setShowCameraButton(hasCamera && (isMobile || hasCamera));
    };

    checkCapability();
  }, []);

  const validateFile = (file: File): boolean => {
    // Check file type
    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
      message.error(`Invalid file type. Allowed types: JPEG, PNG, WebP`);
      return false;
    }

    // Check file size
    if (file.size > MAX_FILE_SIZE_BYTES) {
      message.error(`File too large. Maximum size: ${MAX_FILE_SIZE_MB}MB`);
      return false;
    }

    return true;
  };

  const handleUpload = async (file: File): Promise<boolean> => {
    if (!validateFile(file)) {
      return false;
    }

    setUploading(true);
    setFileList([
      {
        uid: "-1",
        name: file.name,
        status: "uploading",
      },
    ]);

    try {
      const result = await extractFromPhoto(file);

      if (result.success && result.data) {
        message.success("Photo processed successfully!");
        setFileList([
          {
            uid: "-1",
            name: file.name,
            status: "done",
          },
        ]);
        onExtractionComplete(result);
      } else {
        const errorMsg = result.error || "Extraction failed. Please try again.";
        message.error(errorMsg);
        setFileList([
          {
            uid: "-1",
            name: file.name,
            status: "error",
          },
        ]);
        if (onExtractionError) {
          onExtractionError(errorMsg);
        }
      }
    } catch (error: any) {
      const errorMsg = error.response?.data?.message || error.message || "Upload failed. Please try again.";

      // Handle specific error cases
      if (error.response?.status === 413) {
        message.error(`File too large (max ${MAX_FILE_SIZE_MB}MB)`);
      } else if (error.response?.status === 429) {
        message.error("Too many requests. Please try again in a moment.");
      } else if (error.response?.status === 503) {
        message.error("Service temporarily unavailable. LLM quota may be exceeded.");
      } else {
        message.error(errorMsg);
      }

      setFileList([
        {
          uid: "-1",
          name: file.name,
          status: "error",
        },
      ]);

      if (onExtractionError) {
        onExtractionError(errorMsg);
      }
    } finally {
      setUploading(false);
    }

    // Prevent default upload behavior
    return false;
  };

  const uploadProps: UploadProps = {
    beforeUpload: handleUpload,
    accept: ALLOWED_FILE_TYPES.join(","),
    fileList: fileList,
    showUploadList: true,
    multiple: false,
    maxCount: 1,
    onRemove: () => {
      setFileList([]);
    },
  };

  return (
    <div style={{ marginBottom: 24 }}>
      <Alert
        message="Privacy Notice"
        description="Photos are processed immediately and never stored. All processing happens in memory for maximum privacy."
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
      />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Upload {...uploadProps}>
          <Button icon={<UploadOutlined />} loading={uploading} disabled={uploading}>
            {uploading ? "Processing..." : "Upload Photo"}
          </Button>
        </Upload>

        {showCameraButton && (
          <Upload
            {...uploadProps}
            capture="environment" // Use rear camera on mobile
          >
            <Button
              icon={<CameraOutlined />}
              loading={uploading}
              disabled={uploading}
              type={isMobileDevice() ? "primary" : "default"}
            >
              {uploading ? "Processing..." : "Take Photo"}
            </Button>
          </Upload>
        )}
      </div>

      {uploading && (
        <Alert
          message="Processing photo..."
          description="This may take 5-30 seconds depending on the LLM provider and image quality."
          type="info"
          showIcon
          style={{ marginTop: 16 }}
        />
      )}
    </div>
  );
};
