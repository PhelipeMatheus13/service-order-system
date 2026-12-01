import { OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import registry from "./registry.js";

import "./components/response.js";
import "./components/examples.js";
import "./components/security.js";
import "../../modules/user/user.routes.js";
import "../../modules/auth/auth.routes.js";
import "../../modules/customer/customer.routes.js";
import "../../modules/device/device.routes.js";
import "../../modules/service-order/service-order.routes.js";

const generateOpenApiDocument = () => {
    return new OpenApiGeneratorV3(registry.definitions).generateDocument({
        openapi: "3.0.0",
        info: {
            title: "servicer order system",
            version: "1.0.0",
            description: "REST API for Service order management system",
        },
        servers: [{ url: "http://localhost:3000" }],
        tags: [
            { name: "Auth", description: "Authentication endpoints" },
            { name: "User", description: "User management" },
            { name: "Customer", description: "Customer management" },
            { name: "Device", description: "Device management" },
            { name: "Service-order", description: "Service-order management" },
            { name: "Diagnosis", description: "Diagnosis and findings endpoints — part of the Service-order lifecycle" },
            { name: "Quote", description: "Quote endpoints — part of the Service-order lifecycle" },
            { name: "Service-execution", description: "Service-execution endpoints — part of the Service-order lifecycle" },
        ]
    });
};

export { generateOpenApiDocument };