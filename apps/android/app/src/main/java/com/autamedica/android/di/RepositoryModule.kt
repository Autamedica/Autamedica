package com.autamedica.android.di

import com.autamedica.android.data.repository.AppointmentRepositoryImpl
import com.autamedica.android.data.repository.ClinicalVademecumRepositoryImpl
import com.autamedica.android.data.repository.AuthRepositoryImpl
import com.autamedica.android.data.repository.DoctorRepositoryImpl
import com.autamedica.android.data.repository.HealthRepositoryImpl
import com.autamedica.android.data.repository.NotificationRepositoryImpl
import com.autamedica.android.data.repository.ProfileRepositoryImpl
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.ClinicalVademecumRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DoctorRepository
import com.autamedica.android.domain.repository.HealthRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.domain.repository.StorageRepository
import com.autamedica.android.data.repository.StorageRepositoryImpl
import com.autamedica.android.data.repository.TelemedicineRepositoryImpl
import com.autamedica.android.data.repository.FollowupRepositoryImpl
import com.autamedica.android.data.repository.WalletRepositoryImpl
import com.autamedica.android.domain.repository.FollowupRepository
import com.autamedica.android.domain.repository.WalletRepository
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {

    @Binds
    @Singleton
    abstract fun bindAuthRepository(impl: AuthRepositoryImpl): AuthRepository

    @Binds
    @Singleton
    abstract fun bindAppointmentRepository(impl: AppointmentRepositoryImpl): AppointmentRepository

    @Binds
    @Singleton
    abstract fun bindProfileRepository(impl: ProfileRepositoryImpl): ProfileRepository

    @Binds
    @Singleton
    abstract fun bindTelemedicineRepository(impl: TelemedicineRepositoryImpl): TelemedicineRepository

    @Binds
    @Singleton
    abstract fun bindDoctorRepository(impl: DoctorRepositoryImpl): DoctorRepository

    @Binds
    @Singleton
    abstract fun bindDoctorPublicProfileRepository(
        impl: com.autamedica.android.data.repository.DoctorPublicProfileRepositoryImpl,
    ): com.autamedica.android.domain.repository.DoctorPublicProfileRepository

    @Binds
    @Singleton
    abstract fun bindDoctorPatientWorkspaceRepository(
        impl: com.autamedica.android.data.repository.DoctorPatientWorkspaceRepositoryImpl,
    ): com.autamedica.android.domain.repository.DoctorPatientWorkspaceRepository

    @Binds
    @Singleton
    abstract fun bindNotificationRepository(impl: NotificationRepositoryImpl): NotificationRepository

    @Binds
    @Singleton
    abstract fun bindHealthRepository(impl: HealthRepositoryImpl): HealthRepository

    @Binds
    @Singleton
    abstract fun bindChatRepository(impl: com.autamedica.android.data.repository.ChatRepositoryImpl): com.autamedica.android.domain.repository.ChatRepository

    @Binds
    @Singleton
    abstract fun bindStorageRepository(impl: StorageRepositoryImpl): StorageRepository

    @Binds
    @Singleton
    abstract fun bindPrescriptionRepository(impl: com.autamedica.android.data.repository.PrescriptionRepositoryImpl): com.autamedica.android.domain.repository.PrescriptionRepository

    @Binds
    @Singleton
    abstract fun bindClinicalVademecumRepository(impl: ClinicalVademecumRepositoryImpl): ClinicalVademecumRepository

    @Binds
    @Singleton
    abstract fun bindPublicVademecumRepository(
        impl: com.autamedica.android.data.repository.PublicVademecumRepositoryImpl,
    ): com.autamedica.android.domain.repository.PublicVademecumRepository

    @Binds
    @Singleton
    abstract fun bindVademecumValidationRepository(
        impl: com.autamedica.android.data.repository.VademecumValidationRepositoryImpl,
    ): com.autamedica.android.domain.repository.VademecumValidationRepository

    @Binds
    @Singleton
    abstract fun bindClinicalDocumentRepository(impl: com.autamedica.android.data.repository.ClinicalDocumentRepositoryImpl): com.autamedica.android.domain.repository.ClinicalDocumentRepository

    @Binds
    @Singleton
    abstract fun bindFollowupRepository(impl: FollowupRepositoryImpl): FollowupRepository

    @Binds
    @Singleton
    abstract fun bindWalletRepository(impl: WalletRepositoryImpl): WalletRepository

    @Binds
    @Singleton
    abstract fun bindMedicalCertificateRepository(impl: com.autamedica.android.data.repository.MedicalCertificateRepositoryImpl): com.autamedica.android.domain.repository.MedicalCertificateRepository

    @Binds
    @Singleton
    abstract fun bindMedicalOrderRepository(impl: com.autamedica.android.data.repository.MedicalOrderRepositoryImpl): com.autamedica.android.domain.repository.MedicalOrderRepository

    /**
     * Canonical source for on-demand pharmacy dispatch (Gen 2: searching requests,
     * presence heartbeat, real-time incoming offers and atomic claim via RPC).
     */
    @Binds
    @Singleton
    abstract fun bindPharmacyDispatchRepository(impl: com.autamedica.android.data.repository.PharmacyDispatchRepositoryImpl): com.autamedica.android.domain.repository.PharmacyDispatchRepository

    /**
     * Legacy repository for pharmacy on-demand requests (backward compatibility).
     */
    @Binds
    @Singleton
    abstract fun bindPharmacyOnDemandRepository(impl: com.autamedica.android.data.repository.PharmacyOnDemandRepositoryImpl): com.autamedica.android.domain.repository.PharmacyOnDemandRepository

    @Binds
    @Singleton
    abstract fun bindConnectivityObserver(impl: com.autamedica.android.util.NetworkConnectivityObserver): com.autamedica.android.util.ConnectivityObserver
}
