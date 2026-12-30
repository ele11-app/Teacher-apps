// The app's "server", running on the phone: each request the app makes goes to
// the matching handler from handlers.ts instead of over the internet.
import {
    handleAiStatus,
    handleAssessment,
    handleBowPace,
    handleBowParse,
    handleBowStandards,
    handleDifferentiate,
    handleFrame,
    handleFrameExtras,
    handleMaterials,
    handleOcr,
    handlePerformanceTask,
    handlePictureChoose,
    handlePlanScan,
    handleReview,
    handleGame,
    handleReportAnswers,
    handleFreeDeck,
    handleDeckArt,
    handleLocate,
    handleSession,
    handleSlides,
} from './handlers';
import type { RouterContext, RouterResponse } from './sdk';

const routes: Record<string, (ctx: RouterContext) => Promise<RouterResponse>> = {
    '/api/ai/status': handleAiStatus,
    '/api/bow/parse': handleBowParse,
    '/api/bow/standards': handleBowStandards,
    '/api/bow/pace': handleBowPace,
    '/api/plan/frame-extras': handleFrameExtras,
    '/api/ocr': handleOcr,
    '/api/plan/scan': handlePlanScan,
    '/api/plan/frame': handleFrame,
    '/api/plan/materials': handleMaterials,
    '/api/plan/session': handleSession,
    '/api/plan/slides': handleSlides,
    '/api/plan/differentiate': handleDifferentiate,
    '/api/plan/assessment': handleAssessment,
    '/api/plan/ptask': handlePerformanceTask,
    '/api/pictures/choose': handlePictureChoose,
    '/api/plan/review': handleReview,
    '/api/plan/game': handleGame,
    // The same, made on its own from a finished lesson plan.
    '/api/plan/activity': handleGame,
    '/api/plan/report-answers': handleReportAnswers,
    '/api/deck/free': handleFreeDeck,
    '/api/deck/art': handleDeckArt,
    '/api/plan/locate': handleLocate,
};

/** Runs one request and returns { status, data } like a web server would. */
export async function route(url: string, body: unknown): Promise<{ status: number; data: unknown }> {
    const handler = routes[url];
    if (!handler) return { status: 404, data: { error: 'This feature is not available in this version.' } };
    // A copy, like a request sent over the network, so the handlers never change the app's own data.
    const ctx: RouterContext = { body: body === undefined ? {} : JSON.parse(JSON.stringify(body)) };
    const res = await handler(ctx);
    return { status: res.statusCode, data: res.body };
}
