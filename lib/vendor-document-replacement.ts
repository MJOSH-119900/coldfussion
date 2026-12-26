export type VendorVerificationReplacementState = {
    verificationDocPath: string;
    verificationDocType: string;
    verificationReplacementStatus: string;
    verificationReplacementReason: string;
    verificationReplacementPath: string;
    verificationReplacementDocType: string;
    verificationReplacementRequestedAt: string | null;
    verificationReplacementRequestedBy: string;
    verificationReplacementSubmittedAt: string | null;
    verificationReplacementReviewedAt: string | null;
    verificationReplacementAdminNote: string;
};

export type VendorVerificationReplacementUpdate = Partial<VendorVerificationReplacementState> & {
    verificationReplacementStatus: string;
};

export type ReplacementTransition<T> =
    | { success: true; update: T }
    | { success: false; error: string };

export function requestVendorVerificationReplacement(
    current: VendorVerificationReplacementState,
    reason: string,
    requestedAt: string,
    requestedBy: string,
): ReplacementTransition<VendorVerificationReplacementUpdate> {
    if (current.verificationReplacementStatus === 'required' || current.verificationReplacementStatus === 'submitted') {
        return { success: false, error: 'A document replacement request is already in progress.' };
    }
    if (current.verificationReplacementPath) {
        return { success: false, error: 'An old private document still needs cleanup before another replacement can be requested.' };
    }
    return {
        success: true,
        update: {
            verificationReplacementStatus: 'required',
            verificationReplacementReason: reason,
            verificationReplacementPath: '',
            verificationReplacementDocType: '',
            verificationReplacementRequestedAt: requestedAt,
            verificationReplacementRequestedBy: requestedBy,
            verificationReplacementSubmittedAt: null,
            verificationReplacementReviewedAt: null,
            verificationReplacementAdminNote: '',
        },
    };
}

export function submitVendorVerificationReplacement(
    current: VendorVerificationReplacementState,
    path: string,
    documentType: 'CAC' | 'NIN',
    submittedAt: string,
): ReplacementTransition<VendorVerificationReplacementUpdate> {
    if (current.verificationReplacementStatus !== 'required') {
        return { success: false, error: 'There is no document replacement request ready for upload.' };
    }
    if (!path) return { success: false, error: 'Choose a replacement document.' };
    return {
        success: true,
        update: {
            verificationReplacementStatus: 'submitted',
            verificationReplacementPath: path,
            verificationReplacementDocType: documentType,
            verificationReplacementSubmittedAt: submittedAt,
            verificationReplacementReviewedAt: null,
            verificationReplacementAdminNote: '',
        },
    };
}

export function approveVendorVerificationReplacement(
    current: VendorVerificationReplacementState,
    reviewedAt: string,
): ReplacementTransition<VendorVerificationReplacementUpdate> {
    if (current.verificationReplacementStatus !== 'submitted' || !current.verificationReplacementPath) {
        return { success: false, error: 'There is no submitted replacement document to approve.' };
    }
    if (current.verificationReplacementDocType !== 'CAC' && current.verificationReplacementDocType !== 'NIN') {
        return { success: false, error: 'The submitted replacement document has an invalid document type.' };
    }
    return {
        success: true,
        update: {
            verificationDocPath: current.verificationReplacementPath,
            verificationDocType: current.verificationReplacementDocType,
            verificationReplacementStatus: 'approved',
            verificationReplacementPath: current.verificationDocPath,
            verificationReplacementDocType: '',
            verificationReplacementSubmittedAt: null,
            verificationReplacementReviewedAt: reviewedAt,
            verificationReplacementAdminNote: '',
        },
    };
}

export function requestAnotherVendorVerificationUpload(
    current: VendorVerificationReplacementState,
    reason: string,
    reviewedAt: string,
): ReplacementTransition<VendorVerificationReplacementUpdate> {
    if (current.verificationReplacementStatus !== 'submitted' || !current.verificationReplacementPath) {
        return { success: false, error: 'There is no submitted replacement document to return.' };
    }
    return {
        success: true,
        update: {
            verificationReplacementStatus: 'required',
            verificationReplacementDocType: '',
            verificationReplacementSubmittedAt: null,
            verificationReplacementReviewedAt: reviewedAt,
            verificationReplacementAdminNote: reason,
        },
    };
}
