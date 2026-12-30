import { Request, Response } from 'express';
import { BillingService } from '../services/billing.service';
import { IESubmissionService } from '../services/ieSubmission.service';

export class BillingController {
  public static async getOverview(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getOverview(req.user!);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load BFHL billing overview.',
      });
    }
  }

  public static async getRateMaster(_req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getRateMaster();
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load BFHL rate master.',
      });
    }
  }

  public static async upsertRate(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.upsertActivityRate(req.user!, {
        activityId: String(req.body?.activityId || ''),
        unit: String(req.body?.unit || ''),
        rateInr: Number(req.body?.rateInr),
        effectiveFromDate: String(req.body?.effectiveFromDate || ''),
        reason:
          req.body?.reason === null || req.body?.reason === undefined
            ? null
            : String(req.body.reason),
      });
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to save activity billing rate.',
      });
    }
  }

  public static async previewBoqRateSync(_req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.previewBoqRateSync();
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to inspect BOQ rate differences.',
      });
    }
  }

  public static async applyBoqRateSync(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.applyBoqRateSync(req.user!, {
        populateMissing: req.body?.populateMissing !== false,
        overwriteActivityIds: Array.isArray(req.body?.overwriteActivityIds)
          ? req.body.overwriteActivityIds
          : [],
        effectiveFromDate: req.body?.effectiveFromDate
          ? String(req.body.effectiveFromDate)
          : undefined,
        reason:
          req.body?.reason === null || req.body?.reason === undefined
            ? null
            : String(req.body.reason),
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to synchronize BOQ rates.',
      });
    }
  }

  public static async getRateHistory(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getRateHistory(req.query);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load rate change history.',
      });
    }
  }

  public static async getRegister(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getRegister(req.query, req.user!);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load billing register.',
      });
    }
  }

  public static async getRegisterDetail(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getRegisterEntryDetail(
        String(req.params.entryId),
        req.user!
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load billing entry detail.',
      });
    }
  }

  public static async getBillingReports(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getBillingReports(req.query, req.user!);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute billing reports.',
      });
    }
  }

  public static async listStatements(_req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.listStatements();
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to list billing statements.',
      });
    }
  }

  public static async getStatementById(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.getStatementById(String(req.params.id));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load billing statement.',
      });
    }
  }

  public static async previewPeriod(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.previewBillingPeriod(
        {
          periodStartDate: String(req.body?.periodStartDate || ''),
          periodEndDate: String(req.body?.periodEndDate || ''),
          activityId: req.body?.activityId ? String(req.body.activityId) : undefined,
          side: req.body?.side ? String(req.body.side) : undefined,
        },
        req.user!
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to preview billing period.',
      });
    }
  }

  public static async createDraftStatement(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.createDraftStatement(req.user!, {
        periodStartDate: String(req.body?.periodStartDate || ''),
        periodEndDate: String(req.body?.periodEndDate || ''),
        title: req.body?.title ? String(req.body.title) : undefined,
        notes: req.body?.notes ? String(req.body.notes) : undefined,
        workEntryIds: Array.isArray(req.body?.workEntryIds)
          ? req.body.workEntryIds.map(String)
          : undefined,
      });
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to create draft billing statement.',
      });
    }
  }

  public static async finalizeStatement(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.finalizeStatement(
        req.user!,
        String(req.params.id)
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to finalize billing statement.',
      });
    }
  }

  public static async cancelDraftStatement(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.cancelDraftStatement(
        req.user!,
        String(req.params.id)
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to cancel draft statement.',
      });
    }
  }

  public static async previewSelection(req: Request, res: Response): Promise<void> {
    try {
      const workEntryIds = Array.isArray(req.body?.workEntryIds)
        ? req.body.workEntryIds.map(String)
        : [];
      const data = await BillingService.previewSelectedEntries(workEntryIds, req.user!);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to validate selected billing entries.',
      });
    }
  }

  public static async removeEntryFromDraft(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.removeEntryFromDraft(
        req.user!,
        String(req.params.id),
        String(req.body?.workEntryId || '')
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to remove entry from draft.',
      });
    }
  }

  public static async updateStatementBoqRemarks(req: Request, res: Response): Promise<void> {
    try {
      const data = await BillingService.updateStatementBoqRemarks(
        req.user!,
        String(req.params.id),
        req.body?.boqRemarksByActivity || {}
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to save BOQ remarks.',
      });
    }
  }

  public static async listIeSubmissions(req: Request, res: Response): Promise<void> {
    try {
      const data = await IESubmissionService.listSubmittedBills(req.query);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load submitted IE bills.',
      });
    }
  }

  public static async submitBillToIe(req: Request, res: Response): Promise<void> {
    try {
      let workEntryIds: string[] | undefined;
      if (typeof req.body?.workEntryIds === 'string' && req.body.workEntryIds.trim()) {
        try {
          const parsed = JSON.parse(req.body.workEntryIds);
          workEntryIds = Array.isArray(parsed) ? parsed.map(String) : undefined;
        } catch {
          workEntryIds = req.body.workEntryIds.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      } else if (Array.isArray(req.body?.workEntryIds)) {
        workEntryIds = req.body.workEntryIds.map(String);
      }

      const confirmed =
        req.body?.confirmedByAdmin === true ||
        String(req.body?.confirmedByAdmin || '').toLowerCase() === 'true';

      const data = await IESubmissionService.submitBillToIE(req.user!, req.file, {
        statementId: req.body?.statementId ? String(req.body.statementId) : undefined,
        workEntryIds,
        title: req.body?.title ? String(req.body.title) : undefined,
        submissionNotes: req.body?.submissionNotes ? String(req.body.submissionNotes) : undefined,
        submissionMode:
          req.body?.submissionMode === 'INDIVIDUAL' || req.body?.submissionMode === 'BULK_CONSOLIDATED'
            ? req.body.submissionMode
            : undefined,
        confirmedByAdmin: confirmed,
      });

      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to submit bill to IE.',
      });
    }
  }

  public static async getIeSubmissionHistory(req: Request, res: Response): Promise<void> {
    try {
      const data = await IESubmissionService.getSubmissionHistory(String(req.params.id));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'Failed to load IE submission history.',
      });
    }
  }

  public static async updateIeResponse(req: Request, res: Response): Promise<void> {
    try {
      const data = await IESubmissionService.updateIeResponse(
        req.user!,
        String(req.params.id),
        req.file,
        {
          nextStatus: String(req.body?.nextStatus || '') as any,
          ieResponseDate: req.body?.ieResponseDate ? String(req.body.ieResponseDate) : undefined,
          ieReferenceNo: req.body?.ieReferenceNo ? String(req.body.ieReferenceNo) : undefined,
          remarks: req.body?.remarks ? String(req.body.remarks) : undefined,
        }
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to update IE response status.',
      });
    }
  }

  public static async getIeDocumentFile(req: Request, res: Response): Promise<void> {
    try {
      const { absolutePath, mimeType, originalFileName } =
        await IESubmissionService.getDocumentFile(String(req.params.docId));
      res.setHeader('Content-Type', mimeType);
      const disp = String(req.query.download || '') === '1' ? 'attachment' : 'inline';
      const safeName = originalFileName.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Disposition', `${disp}; filename="${safeName}"`);
      res.sendFile(absolutePath);
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'IE submission document not found.',
      });
    }
  }

  public static async listIeDocumentsExport(_req: Request, res: Response): Promise<void> {
    try {
      const data = await IESubmissionService.listSubmissionDocumentsForExport();
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to list IE submission documents.',
      });
    }
  }
}
