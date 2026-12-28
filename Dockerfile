FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src

COPY ["MovieShowcase/MovieShowcase.csproj", "MovieShowcase/"]
RUN dotnet restore "MovieShowcase/MovieShowcase.csproj"

COPY ["MovieShowcase/", "MovieShowcase/"]
WORKDIR /src/MovieShowcase
RUN dotnet publish "MovieShowcase.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS final
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "MovieShowcase.dll"]
