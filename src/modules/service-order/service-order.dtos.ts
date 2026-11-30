import {
    CreateServiceOrderRequest,
    CancelServiceOrderRequest,
    CreateFindingRequest,
    UpdateFindingRequest,
    CompleteDiagnosisRequest,
    CreateQuoteRequest,
    CreateQuoteItemAndComponentsRequest,
    UpdateQuoteItemAndComponentsRequest,
    QuoteDecisionRequest,
    CreatePreApprovedServiceOrderRequest,
    CreatePreApprovedQuoteItemAndComponentsRequest,
    CreateServiceExecutionWithItemsRequest,
    CompleteServiceExecutionItemsRequest,
} from "./service-order.schemas.js";
import {
    CreateServiceOrderInput,
    CancelServiceOrderInput,
    StartDiagnosisInput,
    CreateFindingInput,
    UpdateFindingInput,
    CompleteDiagnosisInput,
    CreateQuoteInput,
    CreateQuoteItemAndComponentsInput,
    UpdateQuoteItemAndComponentsInput,
    QuoteDecisionInput,
    CreatePreApprovedServiceOrderInput,
    CreatePreApprovedQuoteItemAndComponentsInput,
    CreateServiceExecutionWithItemsInput,
    CompleteServiceExecutionItemsInput,
} from "./service-order.types.js";

const createServiceOrderDTO = (body: CreateServiceOrderRequest, createdById: string): CreateServiceOrderInput => ({
    deviceId: body.deviceId,
    reportedProblem: body.reportedProblem,
    createdById
});

const cancelServiceOrderDTO = (body: CancelServiceOrderRequest, serviceOrderId: string, cancelById: string): CancelServiceOrderInput => ({
    serviceOrderId,
    reason: body.reason,
    cancelById
});

const createDiagnosisDTO = (serviceOrderId: string, createdById: string): StartDiagnosisInput => ({
    serviceOrderId,
    createdById
});

const createFindingDTO = (body: CreateFindingRequest, diagnosisId: string, createdById: string): CreateFindingInput => ({
    description: body.description,
    repairable: body.repairable,
    diagnosisId,
    createdById,
});

const updateFindingDTO = (body: UpdateFindingRequest, findingId: string, updatedById: string): UpdateFindingInput => ({
    description: body.description,
    repairable: body.repairable,
    findingId,
    updatedById,
});

const completeDiagnosisDTO = (body: CompleteDiagnosisRequest, diagnosisId: string, completedById: string): CompleteDiagnosisInput => ({
    result: body.result,
    diagnosisId,
    completedById,
});

const createQuoteDTO = (body: CreateQuoteRequest, serviceOrderId: string, createdById: string): CreateQuoteInput => ({
    diagnosisId: body.diagnosisId,
    serviceOrderId,
    createdById,
});

const createQuoteItemAndComponentsDTO = (body: CreateQuoteItemAndComponentsRequest, quoteId: string, createdById: string): CreateQuoteItemAndComponentsInput => ({
    quoteId,
    findingId: body.findingId,
    description: body.description,
    createdById,
    components: body.components
});

const updateQuoteItemAndComponentsDTO = (body: UpdateQuoteItemAndComponentsRequest, quoteItemId: string, updatedById: string): UpdateQuoteItemAndComponentsInput => ({
    quoteItemId,
    description: body.description,
    updatedById,
    components: body.components
});

const quoteDecisionDTO = (body: QuoteDecisionRequest, quoteId: string, decisionRegisteredById: string): QuoteDecisionInput => ({
    quoteId,
    itemDecisions: body.itemDecisions,
    decisionRegisteredById
});

const createPreApprovedServiceOrderDTO = (body: CreatePreApprovedServiceOrderRequest, createdById: string): CreatePreApprovedServiceOrderInput => ({
    reportedProblem: body.reportedProblem,
    deviceId: body.deviceId,
    createdById
});

const createPreApprovedQuoteItemAndComponentsDTO = (
    body: CreatePreApprovedQuoteItemAndComponentsRequest, 
    quoteId: string, 
    createdById: string
): CreatePreApprovedQuoteItemAndComponentsInput => ({
    quoteId,
    description: body.description,
    createdById,
    components: body.components
});

const CreateServiceExecutionWithItemsDTO = (
    body: CreateServiceExecutionWithItemsRequest,  
    serviceOrderId: string, 
    performedById: string
): CreateServiceExecutionWithItemsInput => ({
    serviceOrderId,
    quoteItemIds: body.quoteItemIds,
    performedById,
});


const CompleteServiceExecutionItemsDTO = (
    body: CompleteServiceExecutionItemsRequest,  
    serviceExecutionId: string, 
    performedById: string,
    performedByRole: string,
): CompleteServiceExecutionItemsInput => ({
    serviceExecutionId,
    executedItemIds: body.executedItemIds,
    performedBy: {
        id: performedById,
        role: performedByRole
    }
});

export default {
    createServiceOrderDTO,
    cancelServiceOrderDTO,
    createDiagnosisDTO,
    createFindingDTO,
    updateFindingDTO,
    completeDiagnosisDTO,
    createQuoteDTO,
    createQuoteItemAndComponentsDTO,
    updateQuoteItemAndComponentsDTO,
    quoteDecisionDTO,
    createPreApprovedServiceOrderDTO,
    createPreApprovedQuoteItemAndComponentsDTO,
    CreateServiceExecutionWithItemsDTO,
    CompleteServiceExecutionItemsDTO,
};