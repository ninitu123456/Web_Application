import { adminEmptyQuery } from '../validation/admin.validation.js';
import { workflowId, myReportQuery, reportQuery, createReportInput, updateReportInput } from '../validation/workflow.validation.js';
export function createReportController(service) {
  return {
    async create(req, res) { res.status(201).json({ success: true, data: await service.create(req.user, createReportInput(req.body)) }); },
    async mine(req, res) { res.json({ success: true, ...await service.mine(req.user, myReportQuery(req.query)) }); },
    async list(req, res) { res.json({ success: true, ...await service.list(req.user, reportQuery(req.query)) }); },
    async get(req, res) { adminEmptyQuery(req.query); res.json({ success: true, data: await service.get(req.user, workflowId(req.params.id)) }); },
    async update(req, res) { res.json({ success: true, data: await service.update(req.user, workflowId(req.params.id), updateReportInput(req.body)) }); }
  };
}
