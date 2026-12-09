// Node built‑ins
import express from "express";
import { z } from "zod";
// shared
import registry from "../../shared/docs/registry.js";
import { errorSchema } from "../../shared/docs/components/schemas.js"
import validate from "../../shared/middlewares/validate.js";
import { checkAccessToken, authorize } from "../../shared/middlewares/auth.js";
// local modules
import {
    serviceOrderSchema,
    createServiceOrderSchema,
    cancelServiceOrderSchema,
    diagnosisSchema,
    findingSchema,
    createFindingSchema,
    updateFindingSchema,
    completeDiagnosisSchema,
    createQuoteSchema,
    quoteSchema,
    createQuoteItemAndComponentsSchema,
    quoteItemWithComponentsSchema,
    updateQuoteItemAndComponentsSchema,
    quoteDecisionSchema,
    createPreApprovedServiceOrderSchema,
    createPreApprovedServiceOrderResponseSchema,
    createPreApprovedQuoteItemAndComponentsSchema,
    createServiceExecutionWithItemsSchema,
    serviceExecutionWithItemsSchema,
    CompleteServiceExecutionItemsSchema,
    serviceOrderStatusHistorySchema,
} from "./service-order.schemas.js";
import serviceOrderController from "./service-order.controller.js";

const router = express.Router();

// POST
registry.registerPath({
    tags: ["Service-order"],
    method: "post",
    path: "/service-orders",
    summary: "Creates a new service order (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        body: {
            content: { "application/json": { schema: createServiceOrderSchema } },
        },
    },
    responses: {
        201: {
            description: "service order created successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: serviceOrderSchema,
                        message: z.string().openapi({ example: "Service order created successfully" }),
                    }),
                },
            },
        },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        403: {
            description: "Forbidden, user does not have the required role",
            content: {
                "application/json": {
                    schema: errorSchema,
                    example: {
                        success: false,
                        error: {
                            code: "FORBIDDEN",
                            message: "Access denied",
                        },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/deviceNotFoundError" },
        409: {
            description: "This device already has an active service order",
            content: {
                "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                    example: {
                        success: false,
                        error: {
                            code: "CONFLICT",
                            message: "This device already has an active service order",
                        },
                    },
                },
            },
        },
        422: { $ref: "#/components/responses/createServiceOrderValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(createServiceOrderSchema), serviceOrderController.createServiceOrder);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "post",
    path: "/service-orders/{id}/diagnoses",
    summary: "Start and create a diagnosis (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        201: {
            description: "Diagnosis successfully created",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: diagnosisSchema,
                        message: z.string().openapi({ example: "Diagnosis successfully created" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        409: { $ref: "#/components/responses/startDiagnosisConflictError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/:id/diagnoses", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), serviceOrderController.startDiagnosis);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "post",
    path: "/service-orders/diagnoses/{id}/findings",
    summary: "create a new finding (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: createFindingSchema } },
        },
    },
    responses: {
        201: {
            description: "Finding successfully created",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: findingSchema,
                        message: z.string().openapi({ example: "Finding successfully created" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingDiagnosisIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/diagnosisNotFoundError" },
        409: { $ref: "#/components/responses/createFindingConflictError" },
        422: { $ref: "#/components/responses/createFindingValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/diagnoses/:id/findings", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), serviceOrderController.createFinding);

registry.registerPath({
    tags: ["Quote"],
    method: "post",
    path: "/service-orders/{id}/quotes",
    summary: "create a new quote (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: createQuoteSchema } },
        },
    },
    responses: {
        201: {
            description: "Quote successfully created",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteSchema,
                        message: z.string().openapi({ example: "Quote successfully created" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/diagnosisNotFoundError" },
        409: { $ref: "#/components/responses/createQuoteConflictError" },
        422: { $ref: "#/components/responses/createQuoteValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/:id/quotes", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(createQuoteSchema), serviceOrderController.createQuote);

registry.registerPath({
    tags: ["Quote"],
    method: "post",
    path: "/service-orders/quotes/{id}/items",
    summary: "create a new quote item with components (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: createQuoteItemAndComponentsSchema } },
        },
    },
    responses: {
        201: {
            description: "Quote item successfully created",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteItemWithComponentsSchema,
                        message: z.string().openapi({ example: "Quote item successfully created" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteOrFindingNotFoundError" },
        409: { $ref: "#/components/responses/createQuoteItemAndComponentsConflictError" },
        422: { $ref: "#/components/responses/createQuoteItemAndComponentsValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/quotes/:id/items", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(createQuoteItemAndComponentsSchema), serviceOrderController.createQuoteItem);

registry.registerPath({
    tags: ["Quote"],
    method: "post",
    path: "/service-orders/quotes/{id}/revise",
    summary: "Revise a quote (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        201: {
            description: "Quote successfully revised",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteSchema,
                        message: z.string().openapi({ example: "Quote successfully revised" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Authentication failed",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteOrServiceOrderNotFoundError" },
        409: { $ref: "#/components/responses/reviseQuoteConflictError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/quotes/:id/revise", checkAccessToken, authorize("ADMIN", "ATTENDANT"), serviceOrderController.reviseQuote);

registry.registerPath({
    tags: ["Quote"],
    method: "post",
    path: "/service-orders/quotes/{id}/quote-decision",
    summary: "Submit a quote decision (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: quoteDecisionSchema } },
        },
    },
    responses: {
        201: {
            description: "Quote decision successfully processed",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Quote decision successfully processed" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteOrServiceOrderNotFoundError" },
        409: { $ref: "#/components/responses/quoteDecisionConflictError" },
        422: { $ref: "#/components/responses/quoteDecisionValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/quotes/:id/quote-decision", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(quoteDecisionSchema), serviceOrderController.quoteDecision);

registry.registerPath({
    tags: ["Service-order"],
    method: "post",
    path: "/service-orders/pre-approved",
    summary: "Creates a pre-approved service order (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        body: {
            content: { "application/json": { schema: createPreApprovedServiceOrderSchema } },
        },
    },
    responses: {
        201: {
            description: "Pre-approved service order created successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: createPreApprovedServiceOrderResponseSchema,
                        message: z.string().openapi({ example: "Pre-approved service order created successfully" }),
                    }),
                },
            },
        },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        403: {
            description: "Forbidden, user does not have the required role",
            content: {
                "application/json": {
                    schema: errorSchema,
                    example: {
                        success: false,
                        error: {
                            code: "FORBIDDEN",
                            message: "Access denied",
                        },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/deviceNotFoundError" },
        409: {
            description: "This device already has an active service order",
            content: {
                "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                    example: {
                        success: false,
                        error: {
                            code: "CONFLICT",
                            message: "This device already has an active service order",
                        },
                    },
                },
            },
        },
        422: { $ref: "#/components/responses/createPreApprovedServiceOrderValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/pre-approved", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(createPreApprovedServiceOrderSchema), serviceOrderController.createPreApprovedServiceOrder);

registry.registerPath({
    tags: ["Quote"],
    method: "post",
    path: "/service-orders/quotes/{id}/pre-approved/items",
    summary: "Create a pre-approved quote item with components (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: createPreApprovedQuoteItemAndComponentsSchema } },
        },
    },
    responses: {
        201: {
            description: "Pre-approved quote item and components created successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteItemWithComponentsSchema,
                        message: z.string().openapi({ example: "Pre-approved quote item and components created successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteNotFoundError" },
        409: { $ref: "#/components/responses/createPreApprovedQuoteItemAndComponentsConflictError" },
        422: { $ref: "#/components/responses/createPreApprovedQuoteItemAndComponentsValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/quotes/:id/pre-approved/items", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(createPreApprovedQuoteItemAndComponentsSchema), serviceOrderController.createPreApprovedQuoteItemAndComponents);

registry.registerPath({
    tags: ["Quote"],
    method: "post",
    path: "/service-orders/quotes/{id}/pre-approved/finalize",
    summary: "Finalize a pre-approved quote (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Pre-approved quote finalized successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Pre-approved quote finalized successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteOrServiceOrderNotFoundError" },
        409: { $ref: "#/components/responses/finalizePreApprovedQuoteConflictError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/quotes/:id/pre-approved/finalize", checkAccessToken, authorize("ADMIN", "ATTENDANT"), serviceOrderController.finalizePreApprovedQuote);

registry.registerPath({
    tags: ["Service-execution"],
    method: "post",
    path: "/service-orders/{id}/service-executions",
    summary: "Create a service execution with items (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: createServiceExecutionWithItemsSchema } },
        },
    },
    responses: {
        201: {
            description: "Service execution with items created successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: serviceExecutionWithItemsSchema,
                        message: z.string().openapi({ example: "Service execution with items created successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        409: { $ref: "#/components/responses/createServiceExecutionWithItemsConflictError" },
        422: { $ref: "#/components/responses/createServiceExecutionWithItemsValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/:id/service-executions", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), validate(createServiceExecutionWithItemsSchema), serviceOrderController.createServiceExecutionWithItems);

registry.registerPath({
    tags: ["Service-execution"],
    method: "post",
    path: "/service-orders/service-executions/{id}/items/complete",
    summary: "Complete executed items of a service execution (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: CompleteServiceExecutionItemsSchema } },
        },
    },
    responses: {
        200: {
            description: "Service execution items completed successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Service execution items completed successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceExecutionIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },

                    },
                },
            },
        },
        403: {
            description: "Forbidden — only the technician who started the execution or an ADMIN can complete its items",
            content: {
                "application/json": {
                    schema: errorSchema,
                    example: {
                        success: false,
                        error: {
                            code: "FORBIDDEN",
                            message: "Only the technician who started this execution or an ADMIN can complete its items",
                        },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceExecutionNotFoundError" },
        409: { $ref: "#/components/responses/completeServiceExecutionItemsConflictError" },
        422: { $ref: "#/components/responses/completeServiceExecutionItemsValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/service-executions/:id/items/complete", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), validate(CompleteServiceExecutionItemsSchema), serviceOrderController.completeServiceExecutionItems);

registry.registerPath({
    tags: ["Service-order"],
    method: "post",
    path: "/service-orders/{id}/deliver",
    summary: "Deliver a service order (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Service order delivered successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Service order delivered successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },

                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        409: { $ref: "#/components/responses/deliverServiceOrderConflictError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.post("/:id/deliver", checkAccessToken, authorize("ADMIN", "ATTENDANT"), serviceOrderController.deliverServiceOrder);

// GET 
registry.registerPath({
    tags: ["Service-order"],
    method: "get",
    path: "/service-orders/{id}",
    summary: "Get a service order by ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Service order retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: serviceOrderSchema,
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/:id", checkAccessToken, serviceOrderController.getServiceOrderById);

registry.registerPath({
    tags: ["Service-order"],
    method: "get",
    path: "/service-orders",
    summary: "List all service orders (supports filtering by status, customer and device)",
    security: [{ bearerAuth: [] }],
    request: {
        query: z.object({
            limit: z
                .string()
                .optional()
                .openapi({
                    example: "100",
                    description: "Maximum number of results (defaults to 100).",
                }),
            statuses: z
                .union([z.string(), z.array(z.string())])
                .optional()
                .openapi({
                    description:
                        "Filter by one or more service order statuses. Repeat the parameter to pass multiple values.",
                    example: ["IN_MAINTENANCE"],
                }),
            customerId: z
                .string()
                .uuid()
                .optional()
                .openapi({ example: "550e8400-e29b-41d4-a716-446655440000" }),
            deviceId: z
                .string()
                .uuid()
                .optional()
                .openapi({ example: "550e8400-e29b-41d4-a716-446655440000" }),
        }),
    },
    responses: {
        200: {
            description: "service orders retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: z.array(serviceOrderSchema),
                    }),
                },
            },
        },
        400: {
            description: "Invalid query filter (e.g. unknown status value)",
            content: {
                "application/json": {
                    schema: errorSchema,
                    example: {
                        success: false,
                        error: {
                            code: "BAD_REQUEST",
                            message: "Invalid status filter",
                            details: { invalidStatuses: ["NOT_A_REAL_STATUS"] },
                        },
                    },
                },
            },
        },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/", checkAccessToken, serviceOrderController.listServiceOrders);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "get",
    path: "/service-orders/diagnoses/{id}",
    summary: "Get a diagnosis by ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Diagnosis retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: diagnosisSchema,
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingDiagnosisIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/diagnosisNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/diagnoses/:id", checkAccessToken, serviceOrderController.getDiagnosisById);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "get",
    path: "/service-orders/{id}/diagnoses",
    summary: "Get a diagnosis by service order ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Diagnosis retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: diagnosisSchema,
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderOrDiagnosisNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/:id/diagnoses", checkAccessToken, serviceOrderController.getDiagnosisByServiceOrderId);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "get",
    path: "/service-orders/diagnoses/{id}/findings",
    summary: "Get findings by diagnosis ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Findings retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: z.array(findingSchema),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingDiagnosisIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/diagnosisNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/diagnoses/:id/findings", checkAccessToken, serviceOrderController.listFindingsByDiagnosisId);

registry.registerPath({
    tags: ["Quote"],
    method: "get",
    path: "/service-orders/{id}/quotes",
    summary: "List quotes by service order ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Quotes retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: z.array(quoteSchema),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/:id/quotes", checkAccessToken, serviceOrderController.listQuotesByServiceOrderId);

registry.registerPath({
    tags: ["Quote"],
    method: "get",
    path: "/service-orders/quotes/{id}",
    summary: "Get quote by ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Quote retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteSchema,
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/quotes/:id", checkAccessToken, serviceOrderController.getQuoteById);

registry.registerPath({
    tags: ["Quote"],
    method: "get",
    path: "/service-orders/quote-items/{id}",
    summary: "Get quote item by ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Quote items retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteItemWithComponentsSchema,
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteItemIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteItemNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/quote-items/:id", checkAccessToken, serviceOrderController.getQuoteItemById);

registry.registerPath({
    tags: ["Quote"],
    method: "get",
    path: "/service-orders/quotes/{id}/items",
    summary: "List quote items by quote ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Quote items retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: z.array(quoteItemWithComponentsSchema),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/quotes/:id/items", checkAccessToken, serviceOrderController.listQuoteItemsWithComponentsByQuoteId);

registry.registerPath({
    tags: ["Service-order"],
    method: "get",
    path: "/service-orders/{id}/status-history",
    summary: "List service order status history by ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Service order status history retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: z.array(serviceOrderStatusHistorySchema),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.get("/:id/status-history", checkAccessToken, serviceOrderController.listServiceOrdersStatusHistory);

registry.registerPath({
    tags: ["Service-execution"],
    method: "get",
    path: "/service-orders/service-executions/{id}",
    summary: "Get service execution with items by ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Service execution with items retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: serviceExecutionWithItemsSchema,
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceExecutionIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceExecutionNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
})
router.get("/service-executions/:id", checkAccessToken, serviceOrderController.getServiceExecutionWithItemsById);

registry.registerPath({
    tags: ["Service-execution"],
    method: "get",
    path: "/service-orders/{id}/executions",
    summary: "List service executions with items by service order ID",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Service executions with items retrieved successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: z.array(serviceExecutionWithItemsSchema),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        500: { $ref: "#/components/responses/internalError" },
    }
})
router.get("/:id/executions", checkAccessToken, serviceOrderController.listServiceExecutionWithItemsByServiceOrderId);

// PATCH
registry.registerPath({
    tags: ["Service-order"],
    method: "patch",
    path: "/service-orders/{id}/cancel",
    summary: "Cancel service orders by ID (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: cancelServiceOrderSchema } },
        },
    },
    responses: {
        200: {
            description: "Service order successfully cancelled",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Service order successfully cancelled" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingServiceOrderIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/serviceOrderNotFoundError" },
        409: { $ref: "#/components/responses/cancelServiceOrderConflictError" },
        422: { $ref: "#/components/responses/cancelServiceOrderValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.patch("/:id/cancel", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(cancelServiceOrderSchema), serviceOrderController.cancelServiceOrder);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "patch",
    path: "/service-orders/findings/{id}",
    summary: "Update findings by ID (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: updateFindingSchema } },
        },
    },
    responses: {
        200: {
            description: "Findings successfully updated",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: findingSchema,
                        message: z.string().openapi({ example: "Findings successfully updated" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingFindingIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/findingNotFoundError" },
        409: {
            description: "Finding can no longer be updated in its current state",
            content: {
                "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                    example: {
                        success: false,
                        error: {
                            code: "CONFLICT",
                            message: "Finding can no longer be updated in its current state",
                        },
                    },
                },
            },
        },
        422: { $ref: "#/components/responses/updateFindingValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.patch("/findings/:id", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), validate(updateFindingSchema), serviceOrderController.updateFinding);

registry.registerPath({
    tags: ["Diagnosis"],
    method: "patch",
    path: "/service-orders/diagnoses/{id}/complete",
    summary: "Complete diagnosis by ID (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: completeDiagnosisSchema } },
        },
    },
    responses: {
        200: {
            description: "Diagnosis successfully completed",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: diagnosisSchema,
                        message: z.string().openapi({ example: "Diagnosis successfully completed" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingDiagnosisIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/diagnosisNotFoundError" },
        409: { $ref: "#/components/responses/completeDiagnosisConflictError" },
        422: { $ref: "#/components/responses/completeDiagnosisValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.patch("/diagnoses/:id/complete", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), validate(completeDiagnosisSchema), serviceOrderController.completeDiagnosis);

registry.registerPath({
    tags: ["Quote"],
    method: "patch",
    path: "/service-orders/quote-items/{id}",
    summary: "Update quote item by ID (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
        body: {
            content: { "application/json": { schema: updateQuoteItemAndComponentsSchema } },
        },
    },
    responses: {
        200: {
            description: "Quote items updated successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        data: quoteItemWithComponentsSchema,
                        message: z.string().openapi({ example: "Quote items updated successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteItemIdError" },
        401: {
            description: "Authentication failed or because the authenticated user no longer exists",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                        authenticatedUserNoLongerExists: { $ref: "#/components/examples/authenticatedUserNoLongerExists" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/updateQuoteItemAndComponentsNotFoundError" },
        409: { $ref: "#/components/responses/updateQuoteItemAndComponentsConflictError" },
        422: { $ref: "#/components/responses/updateQuoteItemAndComponentsValidationError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.patch("/quote-items/:id", checkAccessToken, authorize("ADMIN", "ATTENDANT"), validate(updateQuoteItemAndComponentsSchema), serviceOrderController.updateQuoteItemAndComponents);

registry.registerPath({
    tags: ["Quote"],
    method: "patch",
    path: "/service-orders/quotes/{id}/submit",
    summary: "Request quote submission (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Quote submission requested successfully",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Quote submission requested successfully" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteNotFoundError" },
        409: { $ref: "#/components/responses/requestQuoteSubmissionConflictError" },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.patch("/quotes/:id/submit", checkAccessToken, authorize("ADMIN", "ATTENDANT"), serviceOrderController.requestQuoteSubmission);

// DELETE
registry.registerPath({
    tags: ["Diagnosis"],
    method: "delete",
    path: "/service-orders/findings/{id}",
    summary: "Delete findings by ID (requires ADMIN or TECHNICIAN role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Findings successfully deleted",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Findings successfully deleted" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingFindingIdError" },
        401: {
            description: "Authentication failed",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/findingNotFoundError" },
        409: {
            description: "Finding can no longer be deleted in its current state",
            content: {
                "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                    example: {
                        success: false,
                        error: {
                            code: "CONFLICT",
                            message: "Finding can no longer be deleted in its current state",
                        },
                    },
                },
            },
        },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.delete("/findings/:id", checkAccessToken, authorize("ADMIN", "TECHNICIAN"), serviceOrderController.deleteFinding);

registry.registerPath({
    tags: ["Quote"],
    method: "delete",
    path: "/service-orders/quote-items/{id}",
    summary: "Delete quote item by ID (requires ADMIN or ATTENDANT role)",
    security: [{ bearerAuth: [] }],
    request: {
        params: z.object({ id: z.string() }),
    },
    responses: {
        200: {
            description: "Quote item successfully deleted",
            content: {
                "application/json": {
                    schema: z.object({
                        success: z.boolean().openapi({ example: true }),
                        message: z.string().openapi({ example: "Quote item successfully deleted" }),
                    }),
                },
            },
        },
        400: { $ref: "#/components/responses/missingQuoteItemIdError" },
        401: {
            description: "Missing, invalid or expired access token",
            content: {
                "application/json": {
                    schema: errorSchema,
                    examples: {
                        missingAccessToken: { $ref: "#/components/examples/missingAccessToken" },
                        invalidAccessToken: { $ref: "#/components/examples/invalidAccessToken" },
                        accessTokenExpired: { $ref: "#/components/examples/accessTokenExpired" },
                    },
                },
            },
        },
        404: { $ref: "#/components/responses/quoteItemNotFoundError" },
        409: {
            description: "Quote is no longer in DRAFT status",
            content: {
                "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                    example: {
                        success: false,
                        error: {
                            code: "CONFLICT",
                            message: "Quote is no longer in DRAFT status",
                        },
                    },
                },
            },
        },
        500: { $ref: "#/components/responses/internalError" },
    }
});
router.delete("/quote-items/:id", checkAccessToken, authorize("ADMIN", "ATTENDANT"), serviceOrderController.deleteQuoteItem);

export default router;