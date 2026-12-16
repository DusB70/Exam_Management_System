'use client';

import React, { useState } from 'react';
import { apiClient } from '../../lib/api-client';
import { useToast } from '../../hooks/use-toast';
import { AxiosError } from 'axios';
import { ApiResponse, formatEnrollmentDate } from '@ems/shared';
import {
  Upload,
  X,
  FileSpreadsheet,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Download,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import SpreadsheetInspectorModal, {
  InspectorColumn,
  SpreadsheetValidationResult,
} from '../imports/spreadsheet-inspector-modal';
import { validateStudentsSpreadsheetLocally } from '../../lib/spreadsheet-validator';

const STUDENT_INSPECTOR_COLUMNS: InspectorColumn[] = [
  { key: 'fullName', label: 'Full Name', cellClassName: 'font-semibold text-foreground' },
  { key: 'email', label: 'Email', cellClassName: 'font-mono text-[11px]' },
  { key: 'nicNo', label: 'NIC No', cellClassName: 'font-mono' },
  { key: 'indexNumber', label: 'Index No', cellClassName: 'font-mono font-bold' },
  { key: 'registrationNumber', label: 'Registration No', cellClassName: 'font-mono font-bold' },
  { key: 'enrolledDegree', label: 'Degree', cellClassName: 'font-mono font-bold text-primary' },
  {
    key: 'enrollmentDate',
    label: 'Enrollment Date',
    render: (row) => formatEnrollmentDate(row.enrollmentDate || ''),
  },
  { key: 'universityEmail', label: 'University Email' },
  { key: 'enrollmentYear', label: 'Batch', cellClassName: 'font-mono' },
];

interface StudentImportDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function StudentImportDialog({
  open,
  onClose,
  onSuccess,
}: StudentImportDialogProps) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showInspector, setShowInspector] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<SpreadsheetValidationResult | null>(
    null,
  );

  if (!open) return null;

  const resetFileState = () => {
    setFile(null);
    setValidationResult(null);
    setShowInspector(false);
    setError(null);
  };

  const handleClose = () => {
    if (isLoading) return;
    resetFileState();
    setSuccess(null);
    onClose();
  };

  const runLiveValidation = async (targetFile: File) => {
    setIsValidating(true);
    setValidationResult(null);
    setShowInspector(true);

    const formData = new FormData();
    formData.append('file', targetFile);

    try {
      const response = await apiClient.post('/imports/students/validate', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      if (response.data?.data) {
        setValidationResult(response.data.data);
        return;
      }
    } catch (err: any) {
      const axiosError = err as AxiosError<ApiResponse>;
      if (axiosError.response?.status && axiosError.response.status !== 404) {
        const errMsg =
          axiosError.response?.data?.message || 'Failed to validate spreadsheet on server.';
        toast.error(Array.isArray(errMsg) ? errMsg.join(', ') : errMsg);
      }
    } finally {
      setIsValidating(false);
    }

    const fallbackResult = await validateStudentsSpreadsheetLocally(targetFile);
    setValidationResult(fallbackResult);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (
        droppedFile.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
        droppedFile.type === 'application/vnd.ms-excel' ||
        droppedFile.name.endsWith('.xlsx') ||
        droppedFile.name.endsWith('.xls')
      ) {
        setFile(droppedFile);
        setError(null);
        runLiveValidation(droppedFile);
      } else {
        setError('Only Excel spreadsheet files (.xlsx, .xls) are supported.');
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setError(null);
      e.target.value = '';
      runLiveValidation(selectedFile);
    }
  };

  const handleDownloadTemplate = () => {
    const sampleData = [
      {
        fullName: 'Kavindu Nimnada Perera',
        nameWithInitials: 'K.N. Perera',
        email: 'kavindu.perera@std.ems.edu',
        nicNo: '200115603421',
        dateOfBirth: '2001-05-18',
        enrollmentDate: '01/09/2022',
        universityEmail: 'student1@university.example',
        phoneNumber: '+94712345678',
        address: 'No 45, Temple Road, Kandy',
        indexNumber: 'TG/2021/101',
        registrationNumber: 'UWU/BICT/21/101',
        'enrollment year': '21/22',
        'enrolled degree': 'BICT',
      },
      {
        fullName: 'Dinithi Hashara Silva',
        nameWithInitials: 'D.H. Silva',
        email: 'dinithi.silva@std.ems.edu',
        nicNo: '200078901234',
        dateOfBirth: '2000-11-24',
        enrollmentDate: '01/09/2022',
        universityEmail: 'student2@university.example',
        phoneNumber: '+94779876543',
        address: 'No 12, Galle Road, Colombo 03',
        indexNumber: 'TG/2021/102',
        registrationNumber: 'UWU/BET/21/102',
        'enrollment year': '21/22',
        'enrolled degree': 'BET',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'students_bulk_import_template.xlsx');
  };

  const submitImport = async () => {
    if (!file) {
      setError('Please select a file to import.');
      return;
    }

    if (validationResult?.hasBlockingErrors) {
      setShowInspector(true);
      return;
    }

    setIsLoading(true);
    setError(null);
    setSuccess(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await apiClient.post('/imports/students', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      if (response.data?.success) {
        const msg = response.data?.message || 'Students imported successfully!';
        setSuccess(msg);
        toast.success(msg);
        setShowInspector(false);
        setFile(null);
        setValidationResult(null);
        setTimeout(() => {
          onSuccess();
          onClose();
          setSuccess(null);
        }, 1200);
      } else {
        const msg = response.data?.message || 'Bulk import failed.';
        setError(msg);
        toast.error(msg);
        setShowInspector(false);
      }
    } catch (err: any) {
      const axiosError = err as AxiosError<ApiResponse>;
      const errMsg = axiosError.response?.data?.message || 'Error occurred during file upload.';
      const formatted = Array.isArray(errMsg) ? errMsg.join(', ') : errMsg;
      setError(formatted);
      toast.error(formatted);
      setShowInspector(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitImport();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm !m-0">
      <div className="bg-card border border-border/80 w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh] animate-fadeIn">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border/60 flex items-center justify-between bg-secondary/10">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary/10 text-primary rounded-xl">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Bulk Student Import</h3>
              <p className="text-xs text-muted-foreground">
                Upload index register spreadsheet to enroll students
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleUpload} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-4 bg-destructive/10 border border-destructive/20 text-destructive text-xs rounded-xl font-medium flex gap-2.5 items-start">
              <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs rounded-xl font-medium flex gap-2.5 items-center">
              <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Instructions Box */}
          <div className="bg-secondary/20 border border-border/40 p-4 rounded-2xl text-xs space-y-2.5 text-muted-foreground">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-foreground">Spreadsheet Formatting Instructions</h4>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="text-[11px] text-primary hover:underline font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download Template
              </button>
            </div>
            <p>
              Your Excel sheet must contain a header row with the following column headers
              (case-insensitive):
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[10px] bg-secondary/35 p-3 rounded-lg border border-border/50 max-h-[120px] overflow-y-auto">
              <span>• fullName</span>
              <span>• nameWithInitials</span>
              <span>• email</span>
              <span>• nicNo</span>
              <span>• dateOfBirth</span>
              <span>• phoneNumber</span>
              <span>• address</span>
              <span>• indexNumber</span>
              <span>• registrationNumber</span>
              <span>• enrollment year</span>
              <span>• enrolled degree</span>
              <span>• enrollmentDate (required, DD/MM/YYYY)</span>
              <span>• universityEmail (required)</span>
            </div>
            <p className="text-[10px] italic pt-1">
              Note: Default account password will be set to student's NIC number. Column headers are
              case-insensitive.
            </p>
          </div>

          {/* Dropzone Area */}
          <div
            onDragEnter={handleDrag}
            onDragOver={handleDrag}
            onDragLeave={handleDrag}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-2xl p-8 text-center flex flex-col items-center justify-center transition-colors ${
              dragActive
                ? 'border-primary bg-primary/5'
                : file
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-border/80 hover:border-primary/65'
            }`}
          >
            <input
              type="file"
              id="file-upload"
              accept=".xlsx, .xls"
              onChange={handleFileChange}
              className="hidden"
              disabled={isLoading}
            />

            {file ? (
              <div className="space-y-3">
                <FileSpreadsheet
                  className={`h-10 w-10 mx-auto ${
                    validationResult?.hasBlockingErrors ? 'text-destructive' : 'text-emerald-400'
                  }`}
                />
                <div>
                  <p className="text-sm font-bold text-foreground max-w-[280px] truncate mx-auto">
                    {file.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                </div>
                {validationResult && (
                  <div className="flex justify-center">
                    {validationResult.hasBlockingErrors ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-destructive/10 text-destructive text-xs font-semibold rounded-lg border border-destructive/20">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {validationResult.hasHeaderErrors
                          ? 'Header mismatch detected'
                          : `${validationResult.invalidRowsCount} row(s) with errors`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 text-xs font-semibold rounded-lg border border-emerald-500/20">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {validationResult.validRowsCount} valid row(s) ready to import
                      </span>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowInspector(true)}
                    className="px-3 py-1.5 bg-primary/10 text-primary text-xs font-semibold rounded-lg hover:bg-primary/15 transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Open Live Error Inspector
                  </button>
                  <button
                    type="button"
                    onClick={resetFileState}
                    className="px-3 py-1.5 bg-destructive/10 text-destructive text-xs font-semibold rounded-lg hover:bg-destructive/15 transition cursor-pointer"
                  >
                    Remove File
                  </button>
                </div>
              </div>
            ) : (
              <label htmlFor="file-upload" className="cursor-pointer space-y-3">
                <Upload className="h-10 w-10 text-muted-foreground/60 mx-auto transition-transform hover:-translate-y-0.5" />
                <div>
                  <p className="text-sm font-bold text-foreground">
                    Drag & drop your Excel sheet here
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    or{' '}
                    <span className="text-primary hover:underline font-semibold">browse files</span>{' '}
                    from device
                  </p>
                </div>
                <p className="text-[10px] text-muted-foreground/60">
                  Supports .xlsx, .xls spreadsheets up to 10MB
                </p>
              </label>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/60">
            <button
              type="button"
              onClick={handleClose}
              disabled={isLoading}
              className="px-5 py-2.5 bg-secondary text-secondary-foreground font-semibold rounded-xl hover:bg-secondary/90 transition text-sm disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isLoading || isValidating || !file || Boolean(validationResult?.hasBlockingErrors)
              }
              className="px-5 py-2.5 bg-primary text-primary-foreground font-semibold rounded-xl hover:bg-primary/95 transition text-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importing...
                </>
              ) : (
                'Upload & Import'
              )}
            </button>
          </div>
        </form>
      </div>

      <SpreadsheetInspectorModal
        open={showInspector}
        fileName={file?.name}
        subtitle="Bulk Student Import Validation — Inspect column headers, required fields & duplicate records"
        isValidating={isValidating}
        isSubmitting={isLoading}
        validationResult={validationResult}
        columns={STUDENT_INSPECTOR_COLUMNS}
        confirmLabel={`Import ${validationResult?.validRowsCount || 0} Students`}
        onClose={() => setShowInspector(false)}
        onConfirm={submitImport}
      />
    </div>
  );
}
