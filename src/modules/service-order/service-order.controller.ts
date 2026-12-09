import asyncHandler from "../../shared/utils/async.js";
import { badRequest } from "../../shared/errors/errors.js";
import serviceOrderDTO from "./service-order.dtos.js";
import serviceOrderService from "./service-order.service.js";
import { ServiceOrderStatus } from "./service-order.types.js";

const createServiceOrder = asyncHandler(async (req, res) => {
    const input = serviceOrderDTO.createServiceOrderDTO(req.body, String(req.user?.id));
    const serviceOrder = await serviceOrderService.createServiceOrder(input);
    res.status(201).json({
        success: true,
        data: serviceOrder, // service order does not possess any sensitive data, so we can return directly
        message: "Service order created successfully",
    });
});

const getServiceOrderById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const serviceOrder = await serviceOrderService.getServiceOrderById(String(id));
    res.status(200).json({
        success: true,
        data: serviceOrder,
    });
});

const listServiceOrders = asyncHandler(async (req, res) => {
    const limit = req.query.limit ? Number(req.query.limit) : null;
    const customerId = req.query.customerId ? String(req.query.customerId) : null;
    const deviceId = req.query.deviceId ? String(req.query.deviceId) : null;

    // allows receiving multiple statuses
    let statuses: ServiceOrderStatus[] | null = null;
    if (req.query.status) {
        const raw = Array.isArray(req.query.status)
            ? req.query.status.map(String)
            : [String(req.query.status)];

        // check if is a valid status
        const invalid = raw.filter((s) => !Object.values(ServiceOrderStatus).includes(s as ServiceOrderStatus));
        if (invalid.length > 0) {
            throw badRequest({
                message: "Invalid status filter",
                details: { invalidStatuses: invalid },
            });
        }

        statuses = raw as ServiceOrderStatus[];
    }

    const serviceOrders = await serviceOrderService.listServiceOrders({
        options: { limit, customerId, deviceId, statuses },
    });

    res.status(200).json({
        success: true,
        data: serviceOrders,
    });
});

const cancelServiceOrder = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "service order ID is required" });

    const input = serviceOrderDTO.cancelServiceOrderDTO(req.body, String(id), String(req.user?.id));

    await serviceOrderService.cancelServiceOrder(input);

    res.status(200).json({
        success: true,
        message: "Service order successfully cancelled",
    });
});

const startDiagnosis = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "service order ID is required" });

    const input = serviceOrderDTO.createDiagnosisDTO(String(id), String(req.user?.id));

    const diagnosis = await serviceOrderService.startDiagnosis(input);

    res.status(201).json({
        success: true,
        data: diagnosis, // diagnosis does not possess any sensitive data, so we can return directly
        message: "Diagnosis successfully created",
    });
});

const getDiagnosisById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Diagnosis ID is required" });
    const diagnosis = await serviceOrderService.getDiagnosisById(String(id));
    res.status(200).json({
        success: true,
        data: diagnosis,
    });
});

const getDiagnosisByServiceOrderId = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const diagnosis = await serviceOrderService.getDiagnosisByServiceOrderId(String(id));
    res.status(200).json({
        success: true,
        data: diagnosis,
    });
})

const createFinding = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Diagnosis ID is required" });

    const input = serviceOrderDTO.createFindingDTO(req.body, String(id), String(req.user?.id))

    const finding = await serviceOrderService.createFinding(input);
    res.status(201).json({
        success: true,
        data: finding,  // finding does not possess any sensitive data, so we can return directly
        message: "Finding successfully created",
    });
});

const updateFinding = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Finding ID is required" });

    const input = serviceOrderDTO.updateFindingDTO(req.body, String(id), String(req.user?.id))

    const finding = await serviceOrderService.updateFinding(input);
    res.status(200).json({
        success: true,
        data: finding,
        message: "Finding successfully updated",
    });
});

const deleteFinding = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Finding ID is required" });
    await serviceOrderService.deleteFinding(String(id));
    res.status(200).json({
        success: true,
        message: "Finding successfully deleted",
    });
});

const completeDiagnosis = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Diagnosis ID is required" });

    const input = serviceOrderDTO.completeDiagnosisDTO(req.body, String(id), String(req.user?.id))

    const diagnosis = await serviceOrderService.completeDiagnosis(input);
    res.status(200).json({
        success: true,
        data: diagnosis,
        message: "Diagnosis successfully completed",
    });
});

const listFindingsByDiagnosisId = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Diagnosis ID is required" });
    const findings = await serviceOrderService.listFindingsByDiagnosisId({
        diagnosisId: String(id),
    });
    res.status(200).json({
        success: true,
        data: findings,
    });
});

const createQuote = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const input = serviceOrderDTO.createQuoteDTO(req.body, String(id), String(req.user?.id))
    const quote = await serviceOrderService.createQuote(input);
    res.status(201).json({
        success: true,
        data: quote, // quote does not possess any sensitive data, so we can return directly
        message: "Quote successfully created",
    });
});

const createQuoteItem = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    const input = serviceOrderDTO.createQuoteItemAndComponentsDTO(req.body, String(id), String(req.user?.id))
    const quoteItemWithComponents = await serviceOrderService.createQuoteItemAndComponents(input);
    res.status(201).json({
        success: true,
        data: quoteItemWithComponents, // quote item does not possess any sensitive data, so we can return directly
        message: "Quote item successfully created",
    });
});

const getQuoteById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    const quote = await serviceOrderService.getQuoteById(String(id));
    res.status(200).json({
        success: true,
        data: quote,
    });
});

const listQuotesByServiceOrderId = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const quotes = await serviceOrderService.listQuotesByServiceOrderId({
        serviceOrderId: String(id),
    });
    res.status(200).json({
        success: true,
        data: quotes,
    });
});

const getQuoteItemById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote item ID is required" });
    const quoteItemWithComponents = await serviceOrderService.getQuoteItemById(String(id));
    res.status(200).json({
        success: true,
        data: quoteItemWithComponents,
    });
});

const listQuoteItemsWithComponentsByQuoteId = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    const quoteItemsWithComponents = await serviceOrderService.listQuoteItemsWithComponentsByQuoteId({
        quoteId: String(id),
    });
    res.status(200).json({
        success: true,
        data: quoteItemsWithComponents,
    });
});

const updateQuoteItemAndComponents = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote item ID is required" });
    const input = serviceOrderDTO.updateQuoteItemAndComponentsDTO(req.body, String(id), String(req.user?.id))
    const quoteItemsWithComponents = await serviceOrderService.updateQuoteItemAndComponents(input);
    res.status(200).json({
        success: true,
        data: quoteItemsWithComponents,
        message: "Quote item successfully updated",
    });
});

const deleteQuoteItem = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote item ID is required" });
    await serviceOrderService.deleteQuoteItem(String(id));
    res.status(200).json({
        success: true,
        message: "Quote item successfully deleted",
    });
});


const requestQuoteSubmission = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    await serviceOrderService.requestQuoteSubmission({
        quoteId: String(id),
        submissionRequestedBy: String(req.user?.id),
    });
    res.status(200).json({
        success: true,
        message: "Quote submission requested successfully",
    });
});

const reviseQuote = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    const newQuote = await serviceOrderService.reviseQuote({
        quoteId: String(id),
        revisedById: String(req.user?.id),
    });
    res.status(201).json({
        success: true,
        data: newQuote,
        message: "Quote successfully revised",
    });
});

const quoteDecision = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    const input = serviceOrderDTO.quoteDecisionDTO(req.body, String(id), String(req.user?.id));
    await serviceOrderService.quoteDecision(input);
    res.status(200).json({
        success: true,
        message: "Quote decision successfully processed",
    });
});

const createPreApprovedServiceOrder = asyncHandler(async (req, res) => {
    const input = serviceOrderDTO.createPreApprovedServiceOrderDTO(req.body, String(req.user?.id));
    const result = await serviceOrderService.createPreApprovedServiceOrder(input);
    res.status(201).json({
        success: true,
        data: result,
        message: "Pre-approved service order created successfully",
    });
});

const createPreApprovedQuoteItemAndComponents = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    const input = serviceOrderDTO.createPreApprovedQuoteItemAndComponentsDTO(req.body, String(id), String(req.user?.id))
    const quoteItemWithComponents = await serviceOrderService.createPreApprovedQuoteItemAndComponents(input);
    res.status(201).json({
        success: true,
        data: quoteItemWithComponents,
        message: "Pre-approved quote item and components created successfully",
    });
});

const finalizePreApprovedQuote = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Quote ID is required" });
    await serviceOrderService.finalizePreApprovedQuote({
        quoteId: String(id),
        finalizedById: String(req.user?.id),
    });
    res.status(200).json({
        success: true,
        message: "Pre-approved quote finalized successfully",
    });
});

const createServiceExecutionWithItems = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const input = serviceOrderDTO.CreateServiceExecutionWithItemsDTO(req.body, String(id), String(req.user?.id));
    const serviceExecutionWithItems = await serviceOrderService.createServiceExecutionWithItems(input);
    res.status(201).json({
        success: true,
        data: serviceExecutionWithItems,
        message: "Service execution with items created successfully",
    });
});


const completeServiceExecutionItems = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service execution ID is required" });
    const input = serviceOrderDTO.CompleteServiceExecutionItemsDTO(req.body, String(id), String(req.user?.id), String(req.user?.role));
    await serviceOrderService.completeServiceExecutionItems(input);
    res.status(200).json({
        success: true,
        message: "Service execution items completed successfully",
    });
});


const deliverServiceOrder = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    await serviceOrderService.deliverServiceOrder({
        serviceOrderId: String(id),
        deliveredById: String(req.user?.id),
    });
    res.status(200).json({
        success: true,
        message: "Service order delivered successfully",
    });
});

const listServiceOrdersStatusHistory = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const history = await serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId({
        serviceOrderId: String(id),
    });
    res.status(200).json({
        success: true,
        data: history,
    });
});

const getServiceExecutionWithItemsById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service execution ID is required" });
    const serviceExecutionWithItems = await serviceOrderService.getServiceExecutionWithItemsById(String(id));
    res.status(200).json({
        success: true,
        data: serviceExecutionWithItems,
    });
});

const listServiceExecutionWithItemsByServiceOrderId = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!id) throw badRequest({ message: "Service order ID is required" });
    const serviceExecutionWithItems = await serviceOrderService.listServiceExecutionWithItemsByServiceOrderId({
        serviceOrderId: String(id),
    });
    res.status(200).json({
        success: true,
        data: serviceExecutionWithItems,
    });
});

export default {
    createServiceOrder,
    getServiceOrderById,
    listServiceOrders,
    cancelServiceOrder,
    startDiagnosis,
    getDiagnosisById,
    getDiagnosisByServiceOrderId,
    createFinding,
    updateFinding,
    deleteFinding,
    completeDiagnosis,
    listFindingsByDiagnosisId,
    createQuote,
    createQuoteItem,
    getQuoteById,
    listQuotesByServiceOrderId,
    getQuoteItemById,
    listQuoteItemsWithComponentsByQuoteId,
    updateQuoteItemAndComponents,
    deleteQuoteItem,
    requestQuoteSubmission,
    reviseQuote,
    quoteDecision,
    createPreApprovedServiceOrder,
    createPreApprovedQuoteItemAndComponents,
    finalizePreApprovedQuote,
    createServiceExecutionWithItems,
    completeServiceExecutionItems,
    deliverServiceOrder,
    listServiceOrdersStatusHistory,
    getServiceExecutionWithItemsById,
    listServiceExecutionWithItemsByServiceOrderId,
};