import { router, json, error } from '@appdeploy/sdk';
import {
  handleAiStatus,
  handleAssessment,
  handleBowPace,
  handleBowParse,
  handleBowStandards,
  handleFrame,
  handleFrameExtras,
  handleMaterials,
  handleOcr,
  handlePerformanceTask,
  handlePicture,
  handleSession,
  handleSlides,
  handleDifferentiate,
} from './handlers';

import {
  notifySubscribers,
  realtimeSubscriptionRoutes,
} from './realtime-subscribers';

export const handler = router({
  'GET /api/_healthcheck': [async () => json({ message: 'Success' })],
  'GET /api/ai/status': [handleAiStatus],
  'POST /api/ai/status': [handleAiStatus],
  'POST /api/bow/parse': [handleBowParse],
  'POST /api/bow/standards': [handleBowStandards],
  'POST /api/bow/pace': [handleBowPace],
  'POST /api/plan/frame-extras': [handleFrameExtras],
  'POST /api/ocr': [handleOcr],
  'POST /api/plan/frame': [handleFrame],
  'POST /api/plan/materials': [handleMaterials],
  'POST /api/plan/session': [handleSession],
  'POST /api/plan/slides': [handleSlides],
  'POST /api/plan/differentiate': [handleDifferentiate],
  'POST /api/plan/assessment': [handleAssessment],
  'POST /api/plan/ptask': [handlePerformanceTask],
  'POST /api/plan/picture': [handlePicture],

  ...realtimeSubscriptionRoutes,
});
