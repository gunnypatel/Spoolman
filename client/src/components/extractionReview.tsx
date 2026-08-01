import React, { useState } from "react";
import {
  Form,
  Input,
  InputNumber,
  Button,
  Alert,
  Space,
  Tag,
  Typography,
  Select,
  Card,
  Divider,
  Row,
  Col,
} from "antd";
import {
  CheckCircleOutlined,
  WarningOutlined,
  SaveOutlined,
  CloseOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import { useCreate, useSelect, useTranslate, useInvalidate } from "@refinedev/core";
import { useNavigate } from "react-router-dom";
import type { ExtractionResult } from "../utils/photoApi";
import type { IFilament } from "../pages/filaments/model";
import type { IVendor } from "../pages/vendors/model";
import { formatNumberOnUserInput, numberParser, numberParserAllowEmpty } from "../utils/parsing";
import { VendorMatchModal } from "./vendorMatchModal";

const { Title, Text } = Typography;

export interface ExtractionReviewProps {
  extractionResult: ExtractionResult;
  llmProvider?: string;
  llmModel?: string;
  extractionTimeMs?: number;
  onCancel?: () => void;
}

interface FilamentFormValues {
  name?: string;
  vendor_id?: number;
  material?: string;
  diameter?: number;
  color_hex?: string;
  weight?: number;
  spool_weight?: number;
  price?: number;
  density?: number;
}

/**
 * Component to review and edit LLM-extracted filament data before creating filament.
 *
 * Features:
 * - Display extracted fields with confidence scores
 * - Highlight low-confidence fields (<0.7) with warning styling
 * - Allow editing of all fields with native Ant Design clear functionality
 * - Validate required fields (material, diameter, density)
 * - Validate optional fields (price, weight, spool_weight must be >= 0)
 * - Handle vendor matching and creation
 * - Create filament with edited values
 */
export const ExtractionReview: React.FC<ExtractionReviewProps> = ({
  extractionResult,
  llmProvider,
  llmModel,
  extractionTimeMs,
  onCancel,
}) => {
  const [form] = Form.useForm<FilamentFormValues>();
  const { mutate: createFilament, isLoading: isCreating } = useCreate<IFilament>();
  const navigate = useNavigate();
  const t = useTranslate();
  const invalidate = useInvalidate();
  const [vendorId, setVendorId] = useState<number | undefined>();
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [vendorNotFound, setVendorNotFound] = useState(false);

  // Fetch vendors for selection
  const { selectProps: vendorSelectProps, queryResult: vendorQueryResult } = useSelect<IVendor>({
    resource: "vendor",
    optionLabel: "name",
    optionValue: "id",
  });

  // Helper to get confidence score for a field
  const getConfidence = (field: string): number | undefined => {
    return extractionResult.confidence?.[field];
  };

  // Helper to determine if confidence is low
  const isLowConfidence = (field: string): boolean => {
    const confidence = getConfidence(field);
    return confidence !== undefined && confidence < 0.7;
  };

  // Initialize form with extracted values
  React.useEffect(() => {
    const initialValues: FilamentFormValues = {
      name: extractionResult.filament_name,
      material: extractionResult.material,
      diameter: extractionResult.diameter,
      color_hex: extractionResult.color_hex,
      weight: extractionResult.weight,
      spool_weight: extractionResult.spool_weight,
      price: extractionResult.price,
      density: 1.25, // Default density for PLA
    };

    // Try to match vendor by name
    if (extractionResult.vendor && vendorQueryResult.data?.data) {
      const matchedVendor = vendorQueryResult.data.data.find(
        (v) => v.name.toLowerCase() === extractionResult.vendor?.toLowerCase()
      );
      if (matchedVendor) {
        initialValues.vendor_id = matchedVendor.id;
        setVendorId(matchedVendor.id);
        setVendorNotFound(false);
      } else {
        // Vendor was extracted but not found in database
        setVendorNotFound(true);
      }
    }

    form.setFieldsValue(initialValues);
  }, [extractionResult, vendorQueryResult.data, form]);

  const handleSubmit = async (values: FilamentFormValues) => {
    // Ensure required fields are present
    if (!values.material || !values.diameter) {
      return; // Form validation will handle this
    }

    // Set default density if not provided
    if (!values.density) {
      values.density = 1.25;
    }

    createFilament(
      {
        resource: "filament",
        values: values as any,
      },
      {
        onSuccess: (data) => {
          // Invalidate filament list to refresh
          invalidate({
            resource: "filament",
            invalidates: ["list"],
          });

          // Navigate to the created filament detail page
          navigate(`/filaments/show/${data.data.id}`);
        },
      }
    );
  };

  const handleVendorSelected = (selectedVendorId: number) => {
    // Update form with selected vendor
    form.setFieldsValue({ vendor_id: selectedVendorId });
    setVendorId(selectedVendorId);
    setVendorNotFound(false);
    setShowVendorModal(false);

    // Invalidate vendor list to refresh (in case a new vendor was created)
    invalidate({
      resource: "vendor",
      invalidates: ["list"],
    });
  };

  const handleVendorModalCancel = () => {
    setShowVendorModal(false);
  };

  // Render confidence badge
  const renderConfidenceBadge = (field: string) => {
    const confidence = getConfidence(field);
    if (confidence === undefined) return null;

    const percentage = Math.round(confidence * 100);
    const isLow = confidence < 0.7;

    return (
      <Tag
        icon={isLow ? <WarningOutlined /> : <CheckCircleOutlined />}
        color={isLow ? "warning" : "success"}
        style={{ marginLeft: 8 }}
      >
        {percentage}% confident
      </Tag>
    );
  };

  return (
    <Card>
      <Space direction="vertical" size="large" style={{ width: "100%" }}>
        {/* Header */}
        <div>
          <Title level={3}>Review Extracted Data</Title>
          <Text type="secondary">
            Review the extracted information below. Fields with low confidence are highlighted. Edit any incorrect
            values before creating the filament.
          </Text>
        </div>

        {/* Extraction metadata */}
        {(llmProvider || llmModel || extractionTimeMs) && (
          <Alert
            type="info"
            message="Extraction Details"
            description={
              <Space direction="vertical" size="small">
                {llmProvider && (
                  <Text>
                    Provider: <strong>{llmProvider}</strong>
                  </Text>
                )}
                {llmModel && (
                  <Text>
                    Model: <strong>{llmModel}</strong>
                  </Text>
                )}
                {extractionTimeMs && (
                  <Text>
                    Extraction time: <strong>{(extractionTimeMs / 1000).toFixed(1)}s</strong>
                  </Text>
                )}
              </Space>
            }
          />
        )}

        {/* Form */}
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Row gutter={16}>
            {/* Vendor */}
            <Col xs={24} sm={12}>
              <Form.Item
                label={
                  <span>
                    Vendor
                    {renderConfidenceBadge("vendor")}
                  </span>
                }
                name="vendor_id"
                help={
                  vendorNotFound ? (
                    <Space>
                      <Text type="warning">
                        Vendor "{extractionResult.vendor}" not found.
                      </Text>
                      <Button
                        type="link"
                        size="small"
                        icon={<QuestionCircleOutlined />}
                        onClick={() => setShowVendorModal(true)}
                        style={{ padding: 0 }}
                      >
                        Resolve
                      </Button>
                    </Space>
                  ) : undefined
                }
                validateStatus={
                  vendorNotFound ? "warning" : isLowConfidence("vendor") ? "warning" : undefined
                }
              >
                <Select
                  {...vendorSelectProps}
                  placeholder="Select vendor"
                  allowClear
                  showSearch
                  filterOption={(input, option) =>
                    (option?.label?.toString() || "").toLowerCase().includes(input.toLowerCase())
                  }
                />
              </Form.Item>
            </Col>

            {/* Name */}
            <Col xs={24} sm={12}>
              <Form.Item
                label={
                  <span>
                    Name
                    {renderConfidenceBadge("filament_name")}
                  </span>
                }
                name="name"
                validateStatus={isLowConfidence("filament_name") ? "warning" : undefined}
              >
                <Input placeholder="Optional product name" maxLength={64} allowClear />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            {/* Material - REQUIRED */}
            <Col xs={24} sm={12}>
              <Form.Item
                label={
                  <span>
                    Material
                    {renderConfidenceBadge("material")}
                  </span>
                }
                name="material"
                rules={[{ required: true, message: "Material is required" }]}
                validateStatus={isLowConfidence("material") ? "warning" : undefined}
              >
                <Input placeholder="e.g., PLA, PETG, ABS" maxLength={64} allowClear />
              </Form.Item>
            </Col>

            {/* Diameter - REQUIRED */}
            <Col xs={24} sm={12}>
              <Form.Item
                label={
                  <span>
                    Diameter (mm)
                    {renderConfidenceBadge("diameter")}
                  </span>
                }
                name="diameter"
                rules={[{ required: true, message: "Diameter is required" }]}
                validateStatus={isLowConfidence("diameter") ? "warning" : undefined}
              >
                <InputNumber
                  placeholder="1.75 or 2.85"
                  min={0.1}
                  max={10}
                  step={0.05}
                  precision={2}
                  style={{ width: "100%" }}
                  formatter={formatNumberOnUserInput}
                  parser={numberParser}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            {/* Color */}
            <Col xs={24} sm={12}>
              <Form.Item
                label={
                  <span>
                    Color
                    {renderConfidenceBadge("color")}
                  </span>
                }
                name="color_hex"
                validateStatus={isLowConfidence("color") ? "warning" : undefined}
              >
                <Input placeholder="Color name or hex code" maxLength={64} allowClear />
              </Form.Item>
            </Col>

            {/* Density */}
            <Col xs={24} sm={12}>
              <Form.Item
                label="Density (g/cm³)"
                name="density"
                help="Default: 1.25 (PLA). Adjust for other materials."
                rules={[
                  {
                    required: true,
                    type: "number",
                    min: 0,
                    max: 100,
                  },
                ]}
              >
                <InputNumber
                  placeholder="1.25"
                  min={0.1}
                  max={100}
                  step={0.01}
                  precision={2}
                  style={{ width: "100%" }}
                  formatter={formatNumberOnUserInput}
                  parser={numberParser}
                />
              </Form.Item>
            </Col>
          </Row>

          <Divider>Optional Fields</Divider>

          <Row gutter={16}>
            {/* Weight */}
            <Col xs={24} sm={8}>
              <Form.Item
                label={
                  <span>
                    Filament Weight (g)
                    {renderConfidenceBadge("weight")}
                  </span>
                }
                name="weight"
                validateStatus={isLowConfidence("weight") ? "warning" : undefined}
                rules={[
                  {
                    required: false,
                    type: "number",
                    min: 0,
                  },
                ]}
              >
                <InputNumber
                  placeholder="1000"
                  min={0}
                  step={50}
                  precision={0}
                  style={{ width: "100%" }}
                  formatter={formatNumberOnUserInput}
                  parser={numberParserAllowEmpty}
                />
              </Form.Item>
            </Col>

            {/* Spool Weight */}
            <Col xs={24} sm={8}>
              <Form.Item
                label={
                  <span>
                    Spool Weight (g)
                    {renderConfidenceBadge("spool_weight")}
                  </span>
                }
                name="spool_weight"
                validateStatus={isLowConfidence("spool_weight") ? "warning" : undefined}
                rules={[
                  {
                    required: false,
                    type: "number",
                    min: 0,
                  },
                ]}
              >
                <InputNumber
                  placeholder="200"
                  min={0}
                  step={10}
                  precision={0}
                  style={{ width: "100%" }}
                  formatter={formatNumberOnUserInput}
                  parser={numberParserAllowEmpty}
                />
              </Form.Item>
            </Col>

            {/* Price */}
            <Col xs={24} sm={8}>
              <Form.Item
                label={
                  <span>
                    Price {extractionResult.currency && `(${extractionResult.currency})`}
                    {renderConfidenceBadge("price")}
                  </span>
                }
                name="price"
                validateStatus={isLowConfidence("price") ? "warning" : undefined}
                rules={[
                  {
                    required: false,
                    type: "number",
                    min: 0,
                  },
                ]}
              >
                <InputNumber
                  placeholder="19.99"
                  min={0}
                  step={0.5}
                  precision={2}
                  style={{ width: "100%" }}
                  formatter={formatNumberOnUserInput}
                  parser={numberParserAllowEmpty}
                />
              </Form.Item>
            </Col>
          </Row>

          {/* Raw text (if available) */}
          {extractionResult.raw_text && (
            <>
              <Divider>Raw Extracted Text</Divider>
              <Alert
                type="info"
                message="OCR Text"
                description={
                  <pre style={{ whiteSpace: "pre-wrap", wordWrap: "break-word", fontSize: "12px" }}>
                    {extractionResult.raw_text}
                  </pre>
                }
              />
            </>
          )}

          {/* Action buttons */}
          <Form.Item style={{ marginTop: 24 }}>
            <Space>
              <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={isCreating} size="large">
                Create Filament
              </Button>
              {onCancel && (
                <Button onClick={onCancel} icon={<CloseOutlined />} disabled={isCreating}>
                  Cancel
                </Button>
              )}
            </Space>
          </Form.Item>
        </Form>

        {/* Vendor Match Modal */}
        <VendorMatchModal
          visible={showVendorModal}
          extractedVendorName={extractionResult.vendor}
          onVendorSelected={handleVendorSelected}
          onCancel={handleVendorModalCancel}
        />
      </Space>
    </Card>
  );
};
