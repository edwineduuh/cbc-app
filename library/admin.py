from django.contrib import admin

from .models import DocumentPurchase, Resource, ResourceAuditLog


@admin.register(Resource)
class ResourceAdmin(admin.ModelAdmin):
    list_display = ("title", "kind", "category", "grade", "access", "price_kes", "status",
                    "extraction_eligible")
    list_filter = ("kind", "category", "access", "status", "extraction_eligible", "grade")
    search_fields = ("title", "description")


@admin.register(ResourceAuditLog)
class ResourceAuditLogAdmin(admin.ModelAdmin):
    list_display = ("resource_title", "action", "actor", "created_at")
    readonly_fields = [f.name for f in ResourceAuditLog._meta.fields]


@admin.register(DocumentPurchase)
class DocumentPurchaseAdmin(admin.ModelAdmin):
    list_display = ("resource", "user", "amount_kes", "status", "mpesa_code", "created_at", "paid_at")
    list_filter = ("status",)
    search_fields = ("user__username", "user__email", "resource__title", "invoice_id", "mpesa_code", "phone")
    raw_id_fields = ("user", "resource")
    readonly_fields = ("invoice_id", "created_at", "paid_at")
