package com.autamedica.android.domain.repository

import com.autamedica.android.domain.model.PublicVademecum

fun interface PublicVademecumRepository {
    suspend fun load(): PublicVademecum
}
