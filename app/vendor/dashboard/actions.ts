'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireVendor } from '../../../lib/auth';
import { prisma } from '../../../server/db';
import {
    submitVendorVerificationReplacement,
    type VendorVerificationReplacementState,
} from '../../../lib/vendor-document-replacement';
import { validateVendorDocumentFile, type VendorDocumentFile } from '../../../lib/vendor-document-validation';
import {
    deleteVendorVerificationFile,
    uploadVendorVerificationFile,
} from '../../../server/storage';

function getReplacementState(request: VendorVerificationReplacementState) {
    return {
        status: request.verificationReplacementStatus,
        reason: request.verificationReplacementReason,
        adminNote: request.verificationReplacementAdminNote,
        requestedAt: request.verificationReplacementRequestedAt,
        submittedAt: request.verificationReplacementSubmittedAt,
        documentType: request.verificationReplacementDocType,
    };
}

export async function getVendorVerificationReplacementAction() {
    const session = await requireVendor();
    const request = await prisma.vendorRequest.findFirst({
        where: { vendorId: session.vendorId, status: 'approved' },
        orderBy: { createdAt: 'desc' },
        select: {
            verificationDocPath: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    });
    return request ? getReplacementState(request) : null;
}

export async function submitVendorVerificationReplacementAction(formData: FormData) {
    const session = await requireVendor();
    const documentType = formData.get('documentType');
    if (documentType !== 'CAC' && documentType !== 'NIN') {
        return { success: false, error: 'Choose CAC or NIN as the document type.' };
    }

    const request = await prisma.vendorRequest.findFirst({
        where: { vendorId: session.vendorId, status: 'approved' },
        orderBy: { createdAt: 'desc' },
        select: {
            requestId: true,
            verificationDocPath: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    });
    if (!request) return { success: false, error: 'No approved verification application was found for this account.' };
    if (request.verificationReplacementStatus !== 'required') {
        return { success: false, error: 'There is no document replacement request ready for upload.' };
    }

    let file: VendorDocumentFile;
    try {
        file = await validateVendorDocumentFile(formData.get('document'), 'replacement verification document');
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'The replacement document is invalid.' };
    }

    if (request.verificationReplacementPath) {
        try {
            await deleteVendorVerificationFile(request.verificationReplacementPath);
        } catch (error) {
            console.error('Could not remove the previous replacement document before vendor resubmission:', error);
            return { success: false, error: 'The previous upload could not be cleaned up. Contact an administrator before submitting again.' };
        }
        const cleared = await prisma.vendorRequest.updateMany({
            where: {
                requestId: request.requestId,
                vendorId: session.vendorId,
                status: 'approved',
                verificationReplacementStatus: 'required',
                verificationReplacementPath: request.verificationReplacementPath,
            },
            data: { verificationReplacementPath: '', verificationReplacementDocType: '' },
        });
        if (cleared.count !== 1) {
            return { success: false, error: 'The replacement request changed. Refresh the dashboard and try again.' };
        }
        request.verificationReplacementPath = '';
        request.verificationReplacementDocType = '';
    }

    const path = `${session.vendorId}/${request.requestId}/verification-replacements/${randomUUID()}${file.extension}`;
    await uploadVendorVerificationFile(path, file.bytes, file.contentType);

    const transition = submitVendorVerificationReplacement(
        request,
        path,
        documentType,
        new Date().toISOString(),
    );
    if (!transition.success) {
        await deleteVendorVerificationFile(path);
        return transition;
    }

    let updated;
    try {
        updated = await prisma.vendorRequest.updateMany({
            where: {
                requestId: request.requestId,
                vendorId: session.vendorId,
                status: 'approved',
                verificationReplacementStatus: 'required',
                verificationReplacementPath: '',
            },
            data: transition.update,
        });
    } catch (error) {
        try {
            await deleteVendorVerificationFile(path);
        } catch (cleanupError) {
            console.error('Could not clean up an upload after its replacement request failed to save:', cleanupError);
            throw new Error('The replacement could not be saved, and its temporary upload could not be removed. Contact an administrator.');
        }
        throw error;
    }

    if (updated.count !== 1) {
        try {
            await deleteVendorVerificationFile(path);
        } catch (error) {
            console.error('Could not clean up an upload after the replacement request changed:', error);
            return { success: false, error: 'The request changed and the temporary upload could not be removed. Contact an administrator.' };
        }
        return { success: false, error: 'The replacement request changed. Refresh the dashboard and try again.' };
    }

    revalidatePath('/vendor/dashboard');
    revalidatePath('/admin');
    return { success: true };
}
