import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { RouteErrorBoundaryWithLocation } from "@/components/RouteErrorBoundary";

const NotFound = lazy(() => import("./pages/NotFound"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const AppLayout = lazy(() => import("./pages/AppLayout"));
const EditorLayout = lazy(() => import("./components/editor/EditorLayout"));
const ToolsBrowserPage = lazy(() => import("./pages/ToolsBrowserPage"));
const VideoLinkTranscriptPage = lazy(() => import("./pages/VideoLinkTranscriptPage"));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage"));
const NoUploadPage = lazy(() => import("./pages/seo/NoUploadPage"));
const IsItSafePage = lazy(() => import("./pages/seo/IsItSafePage"));
const OfflinePage = lazy(() => import("./pages/seo/OfflinePage"));
const ComparePage = lazy(() => import("./pages/seo/ComparePage"));
const FormatsPage = lazy(() => import("./pages/seo/FormatsPage"));
const ProgrammaticToolPage = lazy(() => import("./pages/seo/ProgrammaticToolPage"));
const DynamicToolLoader = lazy(() => import("./components/DynamicToolLoader"));

const Fallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

const ToolFallback = () => (
  <div className="flex items-center justify-center py-20">
    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="clipsafe-theme">
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <RouteErrorBoundaryWithLocation>
          <Suspense fallback={<Fallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/no-upload" element={<NoUploadPage />} />
              <Route path="/is-it-safe" element={<IsItSafePage />} />
              <Route path="/offline" element={<OfflinePage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/formats" element={<FormatsPage />} />
              <Route path="/convert/:slug" element={<ProgrammaticToolPage routeType="convert" />} />
              <Route path="/compress/:slug" element={<ProgrammaticToolPage routeType="compress" />} />
              <Route path="/guides/:slug" element={<ProgrammaticToolPage routeType="guides" />} />
              <Route path="/editor" element={<EditorLayout />} />
              <Route path="/tools" element={<ToolsBrowserPage />} />
              <Route path="/tools/video-link-transcript" element={<VideoLinkTranscriptPage />} />
              <Route path="/app" element={<AppLayout />}>
                <Route index element={<Navigate to="/app/trim" replace />} />
                <Route
                  path=":toolId"
                  element={
                    <RouteErrorBoundaryWithLocation compact>
                      <Suspense fallback={<ToolFallback />}>
                        <DynamicToolLoader />
                      </Suspense>
                    </RouteErrorBoundaryWithLocation>
                  }
                />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundaryWithLocation>
      </BrowserRouter>
    </TooltipProvider>
  </ThemeProvider>
);

export default App;
