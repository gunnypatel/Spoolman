import React, { useState, useEffect } from "react";
import { Card, Typography, Space, Alert, Steps } from "antd";
import { CameraOutlined, CheckCircleOutlined, FormOutlined } from "@ant-design/icons";
import { PhotoUpload } from "../../components/photoUpload";
import { ExtractionReview } from "../../components/extractionReview";
import type { ExtractionResponse } from "../../utils/photoApi";
import { useTranslate } from "@refinedev/core";

const { Title, Paragraph } = Typography;

/**
 * Custom hook to detect mobile viewport
 */
const useIsMobile = (): boolean => {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return isMobile;
};

/**
 * Page for adding filament from photo upload.
 *
 * Workflow:
 * 1. Upload photo or capture with camera
 * 2. Wait for LLM extraction (5-30 seconds)
 * 3. Review and edit extracted data
 * 4. Create filament
 *
 * Features:
 * - Step-by-step UI (upload → review → create)
 * - Mobile-friendly camera capture
 * - Privacy notice
 * - Error handling
 */
export const FilamentPhotoUpload: React.FC = () => {
  const t = useTranslate();
  const isMobile = useIsMobile();
  const [extractionResult, setExtractionResult] = useState<ExtractionResponse | null>(null);
  const [currentStep, setCurrentStep] = useState(0);

  const handleExtractionComplete = (result: ExtractionResponse) => {
    setExtractionResult(result);
    setCurrentStep(1);
  };

  const handleExtractionError = (error: string) => {
    // Error already shown in PhotoUpload component via message.error
    console.error("Extraction error:", error);
  };

  const handleCancel = () => {
    setExtractionResult(null);
    setCurrentStep(0);
  };

  return (
    <div
      style={{
        padding: "24px",
        // Mobile-optimized padding
        paddingLeft: isMobile ? "16px" : "24px",
        paddingRight: isMobile ? "16px" : "24px",
        paddingTop: isMobile ? "16px" : "24px",
        paddingBottom: isMobile ? "16px" : "24px",
        maxWidth: "1200px",
        margin: "0 auto",
      }}
    >
      <Space direction="vertical" size={isMobile ? "middle" : "large"} style={{ width: "100%" }}>
        {/* Header */}
        <div>
          <Title level={isMobile ? 3 : 2}>
            <CameraOutlined /> Add Filament from Photo
          </Title>
          <Paragraph style={{ fontSize: isMobile ? "14px" : "16px" }}>
            Upload a photo of your filament label and let AI extract the details automatically. This saves you time and
            reduces data entry errors.
          </Paragraph>
        </div>

        {/* Progress steps */}
        <Steps
          current={currentStep}
          direction={isMobile ? "vertical" : "horizontal"}
          size={isMobile ? "small" : "default"}
          items={[
            {
              title: "Upload Photo",
              description: !isMobile ? "Capture or select image" : undefined,
              icon: <CameraOutlined />,
            },
            {
              title: "Review Data",
              description: !isMobile ? "Verify extracted details" : undefined,
              icon: <FormOutlined />,
            },
            {
              title: "Create Filament",
              description: !isMobile ? "Save to inventory" : undefined,
              icon: <CheckCircleOutlined />,
            },
          ]}
        />

        {/* Step 1: Upload */}
        {currentStep === 0 && (
          <Card>
            <Space direction="vertical" size={isMobile ? "middle" : "large"} style={{ width: "100%" }}>
              <div>
                <Title level={isMobile ? 5 : 4}>Step 1: Upload or Capture Photo</Title>
                <Paragraph style={{ fontSize: isMobile ? "14px" : "16px" }}>
                  Take a clear photo of your filament label showing the brand name, material type, diameter, and other
                  details. Supported formats: JPEG, PNG, WebP (max 10MB). iOS photos (HEIC) are automatically converted
                  by your browser.
                </Paragraph>
              </div>

              <Alert
                message="Tips for Best Results"
                description={
                  <ul style={{ marginBottom: 0, fontSize: isMobile ? "13px" : "14px" }}>
                    <li>Ensure good lighting and avoid shadows</li>
                    <li>Keep the label flat and in focus</li>
                    <li>Include the entire label in the photo</li>
                    <li>Avoid blurry or angled shots</li>
                  </ul>
                }
                type="info"
                showIcon
              />

              <PhotoUpload onExtractionComplete={handleExtractionComplete} onExtractionError={handleExtractionError} />
            </Space>
          </Card>
        )}

        {/* Step 2: Review and create */}
        {currentStep === 1 && extractionResult && extractionResult.data && (
          <ExtractionReview
            extractionResult={extractionResult.data}
            llmProvider={extractionResult.llm_provider}
            llmModel={extractionResult.llm_model}
            extractionTimeMs={extractionResult.extraction_time_ms}
            onCancel={handleCancel}
          />
        )}

        {/* Error state */}
        {currentStep === 1 && extractionResult && !extractionResult.success && (
          <Card>
            <Alert
              message="Extraction Failed"
              description={
                <Space direction="vertical" size="small">
                  <Paragraph>{extractionResult.error || "Unable to extract data from the photo."}</Paragraph>
                  <Paragraph>
                    Please try again with a clearer photo, or{" "}
                    <a onClick={handleCancel} style={{ cursor: "pointer" }}>
                      upload a different photo
                    </a>
                    .
                  </Paragraph>
                </Space>
              }
              type="error"
              showIcon
            />
          </Card>
        )}

        {/* Help section */}
        <Card
          title="Need Help?"
          size="small"
          style={{
            fontSize: isMobile ? "13px" : "14px",
          }}
        >
          <Space direction="vertical" size="small">
            <Paragraph style={{ fontSize: isMobile ? "13px" : "14px" }}>
              <strong>Photo requirements:</strong>
            </Paragraph>
            <ul style={{ marginBottom: 0, fontSize: isMobile ? "13px" : "14px" }}>
              <li>File formats: JPEG, PNG, WebP</li>
              <li>Maximum file size: 10MB</li>
              <li>Label must be clearly visible and readable</li>
              <li>iOS photos (HEIC) work fine - browsers auto-convert them</li>
            </ul>
            <Paragraph style={{ marginTop: 16, fontSize: isMobile ? "13px" : "14px" }}>
              <strong>Privacy:</strong> Photos are processed immediately and never stored on the server. All processing
              happens in memory for maximum privacy.
            </Paragraph>
          </Space>
        </Card>
      </Space>
    </div>
  );
};
