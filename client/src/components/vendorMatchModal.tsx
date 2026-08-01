import React, { useState } from "react";
import {
  Modal,
  Radio,
  Space,
  Button,
  Input,
  Select,
  Alert,
  Typography,
  Form,
  message,
} from "antd";
import {
  ShopOutlined,
  SearchOutlined,
  EditOutlined,
} from "@ant-design/icons";
import { useCreate, useList } from "@refinedev/core";
import type { IVendor } from "../pages/vendors/model";

const { Text } = Typography;

export interface VendorMatchModalProps {
  visible: boolean;
  extractedVendorName?: string;
  onVendorSelected: (vendorId: number) => void;
  onCancel: () => void;
}

type VendorMatchOption = "create" | "select" | "manual";

/**
 * Modal for handling unknown vendor names extracted from photos.
 *
 * Provides three options:
 * 1. Create new vendor with the extracted name
 * 2. Select an existing vendor from the list (with fuzzy search)
 * 3. Enter a custom vendor name manually
 *
 * Uses fuzzy string matching to suggest similar vendors and prevent duplicates.
 */
export const VendorMatchModal: React.FC<VendorMatchModalProps> = ({
  visible,
  extractedVendorName,
  onVendorSelected,
  onCancel,
}) => {
  const [selectedOption, setSelectedOption] = useState<VendorMatchOption>("create");
  const [selectedVendorId, setSelectedVendorId] = useState<number | undefined>();
  const [manualVendorName, setManualVendorName] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);

  const { mutate: createVendor } = useCreate<IVendor>();
  const { data: vendorsData, isLoading: isLoadingVendors } = useList<IVendor>({
    resource: "vendor",
    pagination: { current: 1, pageSize: 1000 },
  });

  const vendors = vendorsData?.data || [];

  /**
   * Simple fuzzy matching - checks if vendor name contains the search term
   * or vice versa (case-insensitive)
   */
  const fuzzyMatch = (vendorName: string, searchTerm: string): boolean => {
    const lowerVendor = vendorName.toLowerCase();
    const lowerSearch = searchTerm.toLowerCase();
    return lowerVendor.includes(lowerSearch) || lowerSearch.includes(lowerVendor);
  };

  /**
   * Get suggested vendors based on fuzzy matching with the extracted name
   */
  const getSuggestedVendors = (): IVendor[] => {
    if (!extractedVendorName) return vendors;

    const exactMatch = vendors.filter(
      v => v.name.toLowerCase() === extractedVendorName.toLowerCase()
    );

    if (exactMatch.length > 0) return exactMatch;

    const fuzzyMatches = vendors.filter(v => fuzzyMatch(v.name, extractedVendorName));

    // If we have fuzzy matches, return them; otherwise return all vendors
    return fuzzyMatches.length > 0 ? fuzzyMatches : vendors;
  };

  const suggestedVendors = getSuggestedVendors();

  const handleOk = async () => {
    setIsProcessing(true);

    try {
      if (selectedOption === "create") {
        // Create new vendor with extracted name
        const vendorName = extractedVendorName || "Unknown Vendor";

        createVendor(
          {
            resource: "vendor",
            values: { name: vendorName },
          },
          {
            onSuccess: (data) => {
              message.success(`Vendor "${vendorName}" created successfully`);
              onVendorSelected(data.data.id);
              setIsProcessing(false);
            },
            onError: (error) => {
              message.error(`Failed to create vendor: ${error.message}`);
              setIsProcessing(false);
            },
          }
        );
      } else if (selectedOption === "select") {
        // Use selected existing vendor
        if (!selectedVendorId) {
          message.warning("Please select a vendor from the list");
          setIsProcessing(false);
          return;
        }
        onVendorSelected(selectedVendorId);
        setIsProcessing(false);
      } else if (selectedOption === "manual") {
        // Create vendor with manually entered name
        if (!manualVendorName.trim()) {
          message.warning("Please enter a vendor name");
          setIsProcessing(false);
          return;
        }

        createVendor(
          {
            resource: "vendor",
            values: { name: manualVendorName.trim() },
          },
          {
            onSuccess: (data) => {
              message.success(`Vendor "${manualVendorName.trim()}" created successfully`);
              onVendorSelected(data.data.id);
              setIsProcessing(false);
            },
            onError: (error) => {
              message.error(`Failed to create vendor: ${error.message}`);
              setIsProcessing(false);
            },
          }
        );
      }
    } catch (error) {
      message.error("An unexpected error occurred");
      setIsProcessing(false);
    }
  };

  const handleCancel = () => {
    setSelectedOption("create");
    setSelectedVendorId(undefined);
    setManualVendorName("");
    onCancel();
  };

  return (
    <Modal
      title="Vendor Not Found"
      open={visible}
      onOk={handleOk}
      onCancel={handleCancel}
      confirmLoading={isProcessing}
      width={600}
      okText="Confirm"
      cancelText="Cancel"
    >
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        {extractedVendorName && (
          <Alert
            type="warning"
            message={
              <Text>
                The vendor "<strong>{extractedVendorName}</strong>" was not found in your database.
                Please choose how to proceed:
              </Text>
            }
          />
        )}

        <Radio.Group
          value={selectedOption}
          onChange={(e) => setSelectedOption(e.target.value)}
          style={{ width: "100%" }}
        >
          <Space direction="vertical" size="middle" style={{ width: "100%" }}>
            {/* Option 1: Create new vendor */}
            <Radio value="create">
              <Space>
                <ShopOutlined />
                <Text strong>Create New Vendor</Text>
              </Space>
            </Radio>
            {selectedOption === "create" && extractedVendorName && (
              <div style={{ marginLeft: 24, paddingLeft: 16, borderLeft: "2px solid #d9d9d9" }}>
                <Text type="secondary">
                  A new vendor named "<strong>{extractedVendorName}</strong>" will be created.
                </Text>
              </div>
            )}

            {/* Option 2: Select existing vendor */}
            <Radio value="select">
              <Space>
                <SearchOutlined />
                <Text strong>Select Existing Vendor</Text>
              </Space>
            </Radio>
            {selectedOption === "select" && (
              <div style={{ marginLeft: 24, paddingLeft: 16, borderLeft: "2px solid #d9d9d9" }}>
                <Space direction="vertical" size="small" style={{ width: "100%" }}>
                  {suggestedVendors.length < vendors.length && (
                    <Alert
                      type="info"
                      message={`Found ${suggestedVendors.length} similar vendor(s)`}
                      showIcon
                      style={{ marginBottom: 8 }}
                    />
                  )}
                  <Select
                    showSearch
                    placeholder="Search and select a vendor"
                    style={{ width: "100%" }}
                    value={selectedVendorId}
                    onChange={setSelectedVendorId}
                    loading={isLoadingVendors}
                    filterOption={(input, option) =>
                      (option?.label?.toString() || "").toLowerCase().includes(input.toLowerCase())
                    }
                    options={vendors.map(v => ({
                      label: v.name,
                      value: v.id,
                    }))}
                  />
                  {suggestedVendors.length > 0 && suggestedVendors.length < vendors.length && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Showing similar vendors. Type to search all {vendors.length} vendors.
                    </Text>
                  )}
                </Space>
              </div>
            )}

            {/* Option 3: Enter manually */}
            <Radio value="manual">
              <Space>
                <EditOutlined />
                <Text strong>Enter Custom Name</Text>
              </Space>
            </Radio>
            {selectedOption === "manual" && (
              <div style={{ marginLeft: 24, paddingLeft: 16, borderLeft: "2px solid #d9d9d9" }}>
                <Input
                  placeholder="Enter vendor name"
                  value={manualVendorName}
                  onChange={(e) => setManualVendorName(e.target.value)}
                  maxLength={64}
                  allowClear
                />
                <Text type="secondary" style={{ fontSize: 12, marginTop: 4, display: "block" }}>
                  A new vendor will be created with this name.
                </Text>
              </div>
            )}
          </Space>
        </Radio.Group>
      </Space>
    </Modal>
  );
};
