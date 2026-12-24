import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import AppLayout from "./components/layout/AppLayout";
import HomePage from "./pages/HomePage";
import NotFoundPage from "./pages/NotFoundPage";
import PrivacyPage from "./pages/PrivacyPage";
import ToolPlaceholderPage from "./pages/ToolPlaceholderPage";

const MergePdfPage = lazy(() => import("./pages/tools/MergePdfPage"));
const SplitPdfPage = lazy(() => import("./pages/tools/SplitPdfPage"));
const ImagesToPdfPage = lazy(() => import("./pages/tools/ImagesToPdfPage"));
const PdfToImagesPage = lazy(() => import("./pages/tools/PdfToImagesPage"));
const OrganizePdfPage = lazy(() => import("./pages/tools/OrganizePdfPage"));
const ExtractPdfPage = lazy(() =>
  import("./pages/tools/ExtractDeletePdfPage").then((module) => ({
    default: module.ExtractPdfPage,
  })),
);
const DeletePdfPage = lazy(() =>
  import("./pages/tools/ExtractDeletePdfPage").then((module) => ({
    default: module.DeletePdfPage,
  })),
);
const RotatePdfPage = lazy(() => import("./pages/tools/RotatePdfPage"));
const RemoveMetadataPage = lazy(
  () => import("./pages/tools/RemoveMetadataPage"),
);
const WatermarkPdfPage = lazy(() => import("./pages/tools/WatermarkPdfPage"));
const AddPageNumbersPage = lazy(
  () => import("./pages/tools/AddPageNumbersPage"),
);
const PdfToTextPage = lazy(() => import("./pages/tools/PdfToTextPage"));
const PdfToExcelPage = lazy(() => import("./pages/tools/PdfToExcelPage"));
const PdfToCsvPage = lazy(() => import("./pages/tools/PdfToCsvPage"));
const CompressPdfPage = lazy(() => import("./pages/tools/CompressPdfPage"));
const DocxToPdfPage = lazy(() => import("./pages/tools/DocxToPdfPage"));
const HtmlToPdfPage = lazy(() => import("./pages/tools/HtmlToPdfPage"));

const toolFallback = (
  <p className="mx-auto max-w-3xl px-4 py-12 text-slate-600 sm:px-6">
    Loading tool…
  </p>
);

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route
            path="tools/merge-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <MergePdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/split-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <SplitPdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/images-to-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <ImagesToPdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/pdf-to-images"
            element={
              <Suspense fallback={toolFallback}>
                <PdfToImagesPage />
              </Suspense>
            }
          />
          <Route
            path="tools/organize-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <OrganizePdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/extract-pdf-pages"
            element={
              <Suspense fallback={toolFallback}>
                <ExtractPdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/delete-pdf-pages"
            element={
              <Suspense fallback={toolFallback}>
                <DeletePdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/rotate-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <RotatePdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/remove-pdf-metadata"
            element={
              <Suspense fallback={toolFallback}>
                <RemoveMetadataPage />
              </Suspense>
            }
          />
          <Route
            path="tools/watermark-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <WatermarkPdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/add-page-numbers"
            element={
              <Suspense fallback={toolFallback}>
                <AddPageNumbersPage />
              </Suspense>
            }
          />
          <Route
            path="tools/pdf-to-text"
            element={
              <Suspense fallback={toolFallback}>
                <PdfToTextPage />
              </Suspense>
            }
          />
          <Route
            path="tools/pdf-to-excel"
            element={
              <Suspense fallback={toolFallback}>
                <PdfToExcelPage />
              </Suspense>
            }
          />
          <Route
            path="tools/pdf-to-csv"
            element={
              <Suspense fallback={toolFallback}>
                <PdfToCsvPage />
              </Suspense>
            }
          />
          <Route
            path="tools/compress-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <CompressPdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/html-to-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <HtmlToPdfPage />
              </Suspense>
            }
          />
          <Route
            path="tools/docx-to-pdf"
            element={
              <Suspense fallback={toolFallback}>
                <DocxToPdfPage />
              </Suspense>
            }
          />
          <Route path="tools/:slug" element={<ToolPlaceholderPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
